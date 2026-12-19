-- 이 날짜보다 앞선 회차는 자동으로 만들지 않는다. 회차 번호는 그대로 시작일부터 센다. null이면 제한 없음
alter table public.recurring_items add column create_from date;
-- 이미 있는 항목도 시작일을 고쳤을 때 지난 내역이 생기지 않게 한다
update public.recurring_items set create_from = (now() at time zone 'Asia/Seoul')::date;

create or replace function public._generate_due_recurring(target_ledger uuid, until_date date) returns table(transaction_id uuid, ledger_id uuid, item_name text, amount bigint, occurred_on date)
language plpgsql security definer set search_path='' as $$
#variable_conflict use_column
declare item public.recurring_items%rowtype; due date; creator uuid; created_id uuid;
begin
 if until_date is null or until_date>(now() at time zone 'Asia/Seoul')::date then raise exception 'Invalid due date'; end if;
 for item in select r.* from public.recurring_items r where r.active and r.auto_create and (target_ledger is null or r.ledger_id=target_ledger) and r.start_date<=until_date order by r.id for update loop
   select m.user_id into creator from public.ledger_members m where m.ledger_id=item.ledger_id order by (m.role='owner') desc,m.joined_at,m.user_id limit 1;
   if creator is null then continue; end if;
   for due in
     with candidates as (
       select case when item.frequency='weekly' then item.start_date+n*7
         else ((date_trunc('month',item.start_date)::date + make_interval(months => case when item.frequency='yearly' then n*12 else n end))::date
           + least(case when item.frequency='yearly' then extract(day from item.start_date)::integer else item.day_of_month end,
             extract(day from ((date_trunc('month',item.start_date)::date + make_interval(months => case when item.frequency='yearly' then n*12 else n end))::date + interval '1 month - 1 day'))::integer)-1) end as d
       from generate_series(0,case when item.frequency='weekly' then (until_date-item.start_date)/7 when item.frequency='yearly' then extract(year from age(until_date,item.start_date))::integer+1 else (extract(year from until_date)::integer-extract(year from item.start_date)::integer)*12+extract(month from until_date)::integer-extract(month from item.start_date)::integer end) n
     ), valid as (select d,row_number() over(order by d) ordinal from candidates where d>=item.start_date and d<=until_date and (item.end_date is null or d<=item.end_date))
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
       insert into public.recurring_notification_outbox(transaction_id,ledger_id,item_name,amount) values(created_id,item.ledger_id,item.name,item.amount);
       transaction_id:=created_id; ledger_id:=item.ledger_id; item_name:=item.name; amount:=item.amount; occurred_on:=due; return next;
     end if;
   end loop;
 end loop;
end $$;
