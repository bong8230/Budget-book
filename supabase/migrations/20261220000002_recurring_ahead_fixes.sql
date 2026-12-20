-- 자동 등록을 아직 알리지 않은 내역. 항목의 날짜 하나로는 내역을 옮겼을 때 알림이 빠지거나 겹친다
alter table public.transactions add column notice_due boolean not null default false;
-- 다른 날로 옮긴 내역 때문에 건너뛰는 날이면 그 내역을 적어 둔다
alter table public.skipped_recurring_dates add column moved_transaction uuid;
-- 지운 회차를 '나갈 돈'에서 빼려면 화면도 읽어야 한다
grant select on public.skipped_recurring_dates to authenticated;
create policy skipped_members_read on public.skipped_recurring_dates for select to authenticated
  using (exists (select 1 from public.recurring_items r where r.id = recurring_item_id and public.is_ledger_member(r.ledger_id)));

create or replace function public._generate_due_recurring(target_ledger uuid, until_date date) returns table(transaction_id uuid, ledger_id uuid, item_name text, amount bigint, occurred_on date)
language plpgsql security definer set search_path='' as $$
#variable_conflict use_column
declare item public.recurring_items%rowtype; due date; creator uuid; created_id uuid; horizon date;
begin
 if until_date is null or until_date>(now() at time zone 'Asia/Seoul')::date then raise exception 'Invalid due date'; end if;
 for item in select r.* from public.recurring_items r where r.active and r.auto_create and (target_ledger is null or r.ledger_id=target_ledger) and r.start_date<=public._recurring_horizon(r.ledger_id,until_date,r.ahead_months) order by r.id for update loop
   horizon := public._recurring_horizon(item.ledger_id,until_date,item.ahead_months);
   select m.user_id into creator from public.ledger_members m where m.ledger_id=item.ledger_id order by (m.role='owner') desc,m.joined_at,m.user_id limit 1;
   if creator is null then continue; end if;
   for due in
     with candidates as (
       select case when item.frequency='weekly' then item.start_date+n*7
         else ((date_trunc('month',item.start_date)::date + make_interval(months => case when item.frequency='yearly' then n*12 else n end))::date
           + least(case when item.frequency='yearly' then extract(day from item.start_date)::integer else item.day_of_month end,
             extract(day from ((date_trunc('month',item.start_date)::date + make_interval(months => case when item.frequency='yearly' then n*12 else n end))::date + interval '1 month - 1 day'))::integer)-1) end as d
       from generate_series(0,case when item.frequency='weekly' then (horizon-item.start_date)/7 when item.frequency='yearly' then extract(year from age(horizon,item.start_date))::integer+1 else (extract(year from horizon)::integer-extract(year from item.start_date)::integer)*12+extract(month from horizon)::integer-extract(month from item.start_date)::integer end) n
     ), valid as (select d,row_number() over(order by d) ordinal from candidates where d>=item.start_date and d<=horizon and (item.end_date is null or d<=item.end_date))
     select d from valid where item.max_count is null or ordinal<=item.max_count order by d
   loop
     continue when due < item.create_from;
     continue when exists (
       select 1 from public.skipped_recurring_dates s
       where s.recurring_item_id = item.id and s.occurred_on = due
     );
     created_id := null;
     insert into public.transactions(ledger_id,type,amount,occurred_on,category_id,payment_method_id,merchant,memo,created_by,recurring_item_id,notice_due)
     values(item.ledger_id,item.type,item.amount,due,item.category_id,item.payment_method_id,item.name,item.name,creator,item.id,target_ledger is null or due>until_date)
     on conflict(recurring_item_id,occurred_on) where recurring_item_id is not null do nothing returning id into created_id;
     if created_id is not null then
       transaction_id:=created_id; ledger_id:=item.ledger_id; item_name:=item.name; amount:=item.amount; occurred_on:=due; return next;
     end if;
   end loop;
   -- 미리 등록한 내역은 그 날짜가 됐을 때 한 번만 알린다. 날짜를 옮겨도 빠지거나 겹치지 않게 내역마다 표시해 둔다
   with noticed as (
     update public.transactions t set notice_due=false
       where t.recurring_item_id=item.id and t.notice_due and t.occurred_on<=until_date returning t.id,t.ledger_id,t.amount
   ) insert into public.recurring_notification_outbox(transaction_id,ledger_id,item_name,amount)
     select n.id,n.ledger_id,item.name,n.amount from noticed n on conflict do nothing;
 end loop;
end $$;
alter table public.recurring_items drop column notified_through;

-- 반복을 고치면 아직 나가지 않은 내역도 맞춘다. 알림과 이어진 내역과 오늘까지의 내역은 건드리지 않는다
create or replace function public.sync_future_recurring() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'Asia/Seoul')::date;
  rebuild boolean := not new.active or not new.auto_create
    or (new.type, new.frequency, new.start_date, new.day_of_month) is distinct from (old.type, old.frequency, old.start_date, old.day_of_month);
begin
  -- 날짜가 바뀌면 모두 지우고 저장한 화면이 다시 만든다. 기간이나 횟수만 줄면 넘치는 회차만 지운다
  with gone as (
    delete from public.transactions t where t.recurring_item_id = new.id and t.occurred_on > today
      and not exists (select 1 from public.imports i where i.transaction_id = t.id)
      and (rebuild or t.occurred_on > new.end_date
        or (new.ahead_months < old.ahead_months and t.occurred_on > public._recurring_horizon(new.ledger_id, today, new.ahead_months))
        or (new.max_count is distinct from old.max_count and new.max_count < (
          select case new.frequency
            when 'weekly' then (d.due - new.start_date) / 7
            when 'yearly' then extract(year from d.due)::integer - extract(year from new.start_date)::integer
            else (extract(year from d.due)::integer - extract(year from new.start_date)::integer) * 12 + extract(month from d.due)::integer - extract(month from new.start_date)::integer
          end + 1
          from (select coalesce((select min(s.occurred_on) from public.skipped_recurring_dates s where s.recurring_item_id = new.id and s.moved_transaction = t.id), t.occurred_on) as due) d)))
      returning t.id
  ) delete from public.skipped_recurring_dates s using gone where s.recurring_item_id = new.id and s.moved_transaction = gone.id;
  if rebuild then return null; end if;
  -- 그 달만 따로 고친 값은 그대로 둔다
  update public.transactions t set
    amount = case when t.amount = old.amount then new.amount else t.amount end,
    category_id = case when t.category_id is not distinct from old.category_id then new.category_id else t.category_id end,
    payment_method_id = case when t.payment_method_id is not distinct from old.payment_method_id then new.payment_method_id else t.payment_method_id end,
    merchant = case when t.merchant = old.name then new.name else t.merchant end,
    title = case when t.title = old.name then new.name else t.title end,
    memo = case when t.memo = old.memo then new.memo else t.memo end
  where t.recurring_item_id = new.id and t.occurred_on > today
    and not exists (select 1 from public.imports i where i.transaction_id = t.id)
    and (new.name, new.amount, new.category_id, new.payment_method_id, new.memo) is distinct from (old.name, old.amount, old.category_id, old.payment_method_id, old.memo);
  return null;
end $$;

create or replace function public.keep_moved_recurring() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.skipped_recurring_dates(recurring_item_id, occurred_on, moved_transaction) values (old.recurring_item_id, old.occurred_on, old.id) on conflict do nothing;
  return null;
end $$;
