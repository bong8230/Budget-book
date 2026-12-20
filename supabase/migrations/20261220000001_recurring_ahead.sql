-- 반복 결제를 몇 달 치 미리 내역으로 등록한다. 0이면 날짜가 됐을 때만 등록한다
alter table public.recurring_items add column ahead_months smallint not null default 3 check (ahead_months between 0 and 12);
-- 이 날짜까지는 등록 알림을 보냈다
alter table public.recurring_items add column notified_through date;
-- 이미 있는 항목은 새 화면이 배포된 뒤에 켠다
update public.recurring_items set ahead_months = 0, notified_through = (now() at time zone 'Asia/Seoul')::date;

-- 미리 등록할 마지막 날. 가계부의 한 달이 중간에 잘리지 않게 그 달의 끝까지로 맞춘다
create function public._recurring_horizon(target_ledger uuid, base date, ahead integer) returns date
language sql stable security definer set search_path = '' as $$
  select case when ahead = 0 then base else
    ((date_trunc('month', base)::date + (l.month_start_day - 1))
      + make_interval(months => ahead + case when extract(day from base) >= l.month_start_day then 1 else 0 end))::date - 1 end
  from public.ledgers l where l.id = target_ledger
$$;
revoke all on function public._recurring_horizon(uuid, date, integer) from public, anon, authenticated, service_role;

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
     insert into public.transactions(ledger_id,type,amount,occurred_on,category_id,payment_method_id,merchant,memo,created_by,recurring_item_id)
     values(item.ledger_id,item.type,item.amount,due,item.category_id,item.payment_method_id,item.name,item.name,creator,item.id)
     on conflict(recurring_item_id,occurred_on) where recurring_item_id is not null do nothing returning id into created_id;
     if created_id is not null then
       transaction_id:=created_id; ledger_id:=item.ledger_id; item_name:=item.name; amount:=item.amount; occurred_on:=due; return next;
     end if;
   end loop;
   -- 미리 등록한 내역은 그 날짜가 됐을 때 한 번만 알린다
   insert into public.recurring_notification_outbox(transaction_id,ledger_id,item_name,amount)
     select t.id,t.ledger_id,item.name,t.amount from public.transactions t
     where t.recurring_item_id=item.id and t.occurred_on<=until_date and (item.notified_through is null or t.occurred_on>item.notified_through)
     on conflict do nothing;
   update public.recurring_items r set notified_through=until_date where r.id=item.id and (r.notified_through is null or r.notified_through<until_date);
 end loop;
end $$;

-- 반복을 고치면 아직 나가지 않은 내역도 맞춘다. 알림과 이어진 내역과 오늘까지의 내역은 건드리지 않는다
create function public.sync_future_recurring() returns trigger
language plpgsql security definer set search_path = '' as $$
declare today date := (now() at time zone 'Asia/Seoul')::date;
begin
  if not new.active or not new.auto_create
    or (new.type, new.frequency, new.start_date, new.day_of_month, new.max_count) is distinct from (old.type, old.frequency, old.start_date, old.day_of_month, old.max_count) then
    -- 날짜가 바뀌면 지우고, 저장한 화면이 새 날짜로 다시 만든다
    delete from public.transactions t where t.recurring_item_id = new.id and t.occurred_on > today
      and not exists (select 1 from public.imports i where i.transaction_id = t.id);
    return null;
  end if;
  delete from public.transactions t where t.recurring_item_id = new.id and t.occurred_on > today
    and (t.occurred_on > new.end_date or (new.ahead_months < old.ahead_months and t.occurred_on > public._recurring_horizon(new.ledger_id, today, new.ahead_months)))
    and not exists (select 1 from public.imports i where i.transaction_id = t.id);
  -- 그 달만 따로 고친 값은 그대로 둔다
  update public.transactions t set
    amount = case when t.amount = old.amount then new.amount else t.amount end,
    category_id = case when t.category_id is not distinct from old.category_id then new.category_id else t.category_id end,
    payment_method_id = case when t.payment_method_id is not distinct from old.payment_method_id then new.payment_method_id else t.payment_method_id end,
    merchant = case when t.merchant = old.name then new.name else t.merchant end,
    title = case when t.title = old.name then new.name else t.title end,
    memo = case when t.memo = old.memo then new.memo else t.memo end
  where t.recurring_item_id = new.id and t.occurred_on > today
    and (new.name, new.amount, new.category_id, new.payment_method_id, new.memo) is distinct from (old.name, old.amount, old.category_id, old.payment_method_id, old.memo);
  return null;
end $$;
revoke all on function public.sync_future_recurring() from public, anon, authenticated, service_role;
create trigger sync_future_recurring after update of name, type, amount, day_of_month, category_id, payment_method_id, memo, frequency, start_date, end_date, max_count, active, auto_create, ahead_months
  on public.recurring_items for each row execute function public.sync_future_recurring();

-- 반복을 지우면 아직 나가지 않은 내역도 지운다
create function public.remove_future_recurring() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.transactions t where t.recurring_item_id = old.id and t.occurred_on > (now() at time zone 'Asia/Seoul')::date
    and not exists (select 1 from public.imports i where i.transaction_id = t.id);
  return old;
end $$;
revoke all on function public.remove_future_recurring() from public, anon, authenticated, service_role;
create trigger remove_future_recurring before delete on public.recurring_items
  for each row execute function public.remove_future_recurring();

-- 자동 등록된 내역의 날짜를 옮기면 원래 날짜에 다시 만들지 않는다
create function public.keep_moved_recurring() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.skipped_recurring_dates values (old.recurring_item_id, old.occurred_on) on conflict do nothing;
  return null;
end $$;
revoke all on function public.keep_moved_recurring() from public, anon, authenticated, service_role;
create trigger keep_moved_recurring after update of occurred_on on public.transactions
  for each row when (old.recurring_item_id is not null and new.recurring_item_id = old.recurring_item_id and new.occurred_on <> old.occurred_on)
  execute function public.keep_moved_recurring();
