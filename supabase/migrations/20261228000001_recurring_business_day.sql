-- 반복 결제일이 쉬는 날이면 다음 평일로 옮긴다. 항목마다 켜고 끈다
alter table public.recurring_items add column shift_holidays boolean not null default false;

-- 평일인 공휴일과 대체공휴일. 2027년까지는 발표된 날짜이고, 그 뒤는 지금 규정과 음력으로 계산했다.
-- 임시공휴일이나 선거일이 새로 정해지면 여기에 넣는다
create table public.holidays (day date primary key, name text not null);
alter table public.holidays enable row level security;
revoke all on public.holidays from public, anon, authenticated;
insert into public.holidays(day, name) values
('2026-01-01','신정'),('2026-02-16','설날'),('2026-02-17','설날'),('2026-02-18','설날'),('2026-03-02','삼일절 대체'),('2026-05-01','노동절'),('2026-05-05','어린이날'),('2026-05-25','부처님오신날 대체'),('2026-07-17','제헌절'),('2026-08-17','광복절 대체'),('2026-09-24','추석'),('2026-09-25','추석'),('2026-10-05','개천절 대체'),('2026-10-09','한글날'),('2026-12-25','성탄절'),
  ('2027-01-01','신정'),('2027-02-08','설날'),('2027-02-09','설날 대체'),('2027-03-01','삼일절'),('2027-05-03','노동절 대체'),('2027-05-05','어린이날'),('2027-05-13','부처님오신날'),('2027-07-19','제헌절 대체'),('2027-08-16','광복절 대체'),('2027-09-14','추석'),('2027-09-15','추석'),('2027-09-16','추석'),('2027-10-04','개천절 대체'),('2027-10-11','한글날 대체'),('2027-12-27','성탄절 대체'),
  ('2028-01-26','설날'),('2028-01-27','설날'),('2028-01-28','설날'),('2028-03-01','삼일절'),('2028-04-12','국회의원 선거'),('2028-05-01','노동절'),('2028-05-02','부처님오신날'),('2028-05-05','어린이날'),('2028-06-06','현충일'),('2028-07-17','제헌절'),('2028-08-15','광복절'),('2028-10-02','추석'),('2028-10-03','추석·개천절'),('2028-10-04','추석'),('2028-10-05','추석 대체'),('2028-10-09','한글날'),('2028-12-25','성탄절'),
  ('2029-01-01','신정'),('2029-02-12','설날'),('2029-02-13','설날'),('2029-02-14','설날'),('2029-03-01','삼일절'),('2029-05-01','노동절'),('2029-05-07','어린이날 대체'),('2029-05-21','부처님오신날 대체'),('2029-06-06','현충일'),('2029-07-17','제헌절'),('2029-08-15','광복절'),('2029-09-21','추석'),('2029-09-24','추석 대체'),('2029-10-03','개천절'),('2029-10-09','한글날'),('2029-12-25','성탄절'),
  ('2030-01-01','신정'),('2030-02-04','설날'),('2030-02-05','설날 대체'),('2030-03-01','삼일절'),('2030-05-01','노동절'),('2030-05-06','어린이날 대체'),('2030-05-09','부처님오신날'),('2030-06-06','현충일'),('2030-07-17','제헌절'),('2030-08-15','광복절'),('2030-09-11','추석'),('2030-09-12','추석'),('2030-09-13','추석'),('2030-10-03','개천절'),('2030-10-09','한글날'),('2030-12-25','성탄절'),
  ('2031-01-01','신정'),('2031-01-22','설날'),('2031-01-23','설날'),('2031-01-24','설날'),('2031-03-03','삼일절 대체'),('2031-05-01','노동절'),('2031-05-05','어린이날'),('2031-05-28','부처님오신날'),('2031-06-06','현충일'),('2031-07-17','제헌절'),('2031-08-15','광복절'),('2031-09-30','추석'),('2031-10-01','추석'),('2031-10-02','추석'),('2031-10-03','개천절'),('2031-10-09','한글날'),('2031-12-25','성탄절'),
  ('2032-01-01','신정'),('2032-02-10','설날'),('2032-02-11','설날'),('2032-02-12','설날'),('2032-03-01','삼일절'),('2032-05-03','노동절 대체'),('2032-05-05','어린이날'),('2032-05-17','부처님오신날 대체'),('2032-07-19','제헌절 대체'),('2032-08-16','광복절 대체'),('2032-09-20','추석'),('2032-09-21','추석 대체'),('2032-10-04','개천절 대체'),('2032-10-11','한글날 대체'),('2032-12-27','성탄절 대체'),
  ('2033-01-31','설날'),('2033-02-01','설날'),('2033-02-02','설날 대체'),('2033-03-01','삼일절'),('2033-05-02','노동절 대체'),('2033-05-05','어린이날'),('2033-05-06','부처님오신날'),('2033-06-06','현충일'),('2033-07-18','제헌절 대체'),('2033-08-15','광복절'),('2033-09-07','추석'),('2033-09-08','추석'),('2033-09-09','추석'),('2033-10-03','개천절'),('2033-10-10','한글날 대체'),('2033-12-26','성탄절 대체'),
  ('2034-02-20','설날'),('2034-02-21','설날 대체'),('2034-03-01','삼일절'),('2034-05-01','노동절'),('2034-05-05','어린이날'),('2034-05-25','부처님오신날'),('2034-06-06','현충일'),('2034-07-17','제헌절'),('2034-08-15','광복절'),('2034-09-26','추석'),('2034-09-27','추석'),('2034-09-28','추석'),('2034-10-03','개천절'),('2034-10-09','한글날'),('2034-12-25','성탄절'),
  ('2035-01-01','신정'),('2035-02-07','설날'),('2035-02-08','설날'),('2035-02-09','설날'),('2035-03-01','삼일절'),('2035-05-01','노동절'),('2035-05-07','어린이날 대체'),('2035-05-15','부처님오신날'),('2035-06-06','현충일'),('2035-07-17','제헌절'),('2035-08-15','광복절'),('2035-09-17','추석'),('2035-09-18','추석 대체'),('2035-10-03','개천절'),('2035-10-09','한글날'),('2035-12-25','성탄절');

create function public._next_business_day(base date) returns date
language plpgsql stable security definer set search_path = '' as $$
declare result date := base;
begin
  while extract(isodow from result) >= 6 or exists (select 1 from public.holidays h where h.day = result) loop
    result := result + 1;
  end loop;
  return result;
end $$;
revoke all on function public._next_business_day(date) from public, anon, authenticated, service_role;

-- 알림의 날짜가 이 내역의 결제로 볼 만한지. 보통은 하루 차이까지이고,
-- 반복 결제는 원래 결제일부터 쉬는 날을 넘긴 다음 평일까지 본다 (임시공휴일을 몰라도 맞도록 평일 하루를 더 준다)
create function public._same_payment(target uuid, recurring uuid, booked date, paid date) returns boolean
language sql stable security definer set search_path = '' as $$
  select abs(booked - paid) <= 1 or (recurring is not null
    and paid between greatest(booked - 14, least(booked, coalesce((select min(s.occurred_on) from public.skipped_recurring_dates s
        where s.recurring_item_id = recurring and s.moved_transaction = target), booked))) - 1
      and public._next_business_day(public._next_business_day(booked) + 1))
$$;
revoke all on function public._same_payment(uuid, uuid, date, date) from public, anon, authenticated, service_role;

create function public._matching_transaction(target_ledger uuid, amount_value bigint, type_value text, date_value date, payment_value uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select t.id from public.transactions t
  where t.ledger_id = target_ledger and t.amount = amount_value and t.type = type_value
    and t.occurred_on between date_value - 20 and date_value + 15
    and not exists (select 1 from public.imports i where i.transaction_id = t.id)
    and public._same_payment(t.id, t.recurring_item_id, t.occurred_on, date_value)
  -- 같은 금액이 여럿이면 날짜, 결제수단이 맞는 것, 아직 다른 알림의 짝이 아닌 것 순으로 고른다
  order by abs(t.occurred_on - date_value), (payment_value is not null and t.payment_method_id is not distinct from payment_value) desc,
    exists (select 1 from public.imports i where i.duplicate_of = t.id and i.status = 'pending'), t.created_at, t.id limit 1
$$;
revoke all on function public._matching_transaction(uuid, bigint, text, date, uuid) from public, anon, authenticated, service_role;

create or replace function public._generate_due_recurring(target_ledger uuid, until_date date) returns table(transaction_id uuid, ledger_id uuid, item_name text, amount bigint, occurred_on date)
language plpgsql security definer set search_path='' as $$
#variable_conflict use_column
declare item public.recurring_items%rowtype; due date; creator uuid; created_id uuid; horizon date; pay_day date;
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
     -- 쉬는 날이면 다음 평일에 나간다. 매주 반복이 다음 회차와 겹치거나 그날 내역이 이미 있으면 옮기지 않는다
     pay_day := case when item.shift_holidays then public._next_business_day(due) else due end;
     if pay_day<>due and ((item.frequency='weekly' and pay_day-due>=7)
       or exists (select 1 from public.transactions t where t.recurring_item_id=item.id and t.occurred_on=pay_day)) then pay_day := due; end if;
     continue when pay_day < item.create_from;
     continue when exists (select 1 from public.transactions t where t.recurring_item_id=item.id and t.occurred_on=due);
     continue when exists (
       select 1 from public.skipped_recurring_dates s
       where s.recurring_item_id = item.id and s.occurred_on = due
     );
     created_id := null;
     insert into public.transactions(ledger_id,type,amount,occurred_on,category_id,payment_method_id,merchant,memo,created_by,recurring_item_id,notice_due)
     values(item.ledger_id,item.type,item.amount,pay_day,item.category_id,item.payment_method_id,item.name,item.name,creator,item.id,target_ledger is null or pay_day>until_date)
     on conflict(recurring_item_id,occurred_on) where recurring_item_id is not null do nothing returning id into created_id;
     if created_id is not null then
       if pay_day<>due then
         insert into public.skipped_recurring_dates(recurring_item_id,occurred_on,moved_transaction) values(item.id,due,created_id) on conflict do nothing;
       end if;
       transaction_id:=created_id; ledger_id:=item.ledger_id; item_name:=item.name; amount:=item.amount; occurred_on:=pay_day; return next;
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

create or replace function public.sync_future_recurring() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'Asia/Seoul')::date;
  moved record;
  rebuild boolean := not new.active or not new.auto_create
    or (new.type, new.frequency, new.start_date, new.day_of_month) is distinct from (old.type, old.frequency, old.start_date, old.day_of_month);
begin
  -- 날짜가 바뀌면 모두 지우고 저장한 화면이 다시 만든다. 기간이나 횟수만 줄면 넘치는 회차만 지운다
  with gone as (
    delete from public.transactions t where t.recurring_item_id = new.id and t.occurred_on > today
      -- 결제일은 지났고 쉬는 날이라 밀린 회차는 이미 나갈 돈이라 남긴다
      and not exists (select 1 from public.skipped_recurring_dates s where s.recurring_item_id = new.id and s.moved_transaction = t.id
        and s.occurred_on <= today and t.occurred_on = public._next_business_day(s.occurred_on))
      and not exists (select 1 from public.imports i where i.transaction_id = t.id)
      -- 쉬는 날이라 밀린 회차는 원래 결제일로 기간을 따진다
      and (rebuild or coalesce((select min(s.occurred_on) from public.skipped_recurring_dates s where s.recurring_item_id = new.id and s.moved_transaction = t.id), t.occurred_on) > new.end_date
        or (new.ahead_months < old.ahead_months and coalesce((select min(s.occurred_on) from public.skipped_recurring_dates s where s.recurring_item_id = new.id and s.moved_transaction = t.id), t.occurred_on) > public._recurring_horizon(new.ledger_id, today, new.ahead_months))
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
  -- 쉬는 날 보정을 켜고 끄면 따로 고친 값을 살린 채 날짜만 옮긴다. 직접 옮긴 내역은 그대로 둔다
  if new.shift_holidays and not old.shift_holidays then
    for moved in select t.id, t.occurred_on as due, public._next_business_day(t.occurred_on) as pay_day from public.transactions t
      where t.recurring_item_id = new.id and t.occurred_on > today and public._next_business_day(t.occurred_on) <> t.occurred_on
        and not exists (select 1 from public.imports i where i.transaction_id = t.id)
        and not exists (select 1 from public.skipped_recurring_dates s where s.recurring_item_id = new.id and s.moved_transaction = t.id)
    loop
      continue when new.frequency = 'weekly' and moved.pay_day - moved.due >= 7;
      continue when exists (select 1 from public.transactions t where t.recurring_item_id = new.id and t.occurred_on = moved.pay_day);
      update public.transactions t set occurred_on = moved.pay_day where t.id = moved.id;
    end loop;
  elsif old.shift_holidays and not new.shift_holidays then
    for moved in select t.id, s.occurred_on as due from public.transactions t
      join public.skipped_recurring_dates s on s.recurring_item_id = new.id and s.moved_transaction = t.id
      where t.recurring_item_id = new.id and s.occurred_on > today and t.occurred_on > s.occurred_on and t.occurred_on = public._next_business_day(s.occurred_on)
        and not exists (select 1 from public.imports i where i.transaction_id = t.id)
        and not exists (select 1 from public.skipped_recurring_dates o where o.recurring_item_id = new.id and o.moved_transaction = t.id and o.occurred_on <> s.occurred_on)
    loop
      continue when exists (select 1 from public.transactions t where t.recurring_item_id = new.id and t.occurred_on = moved.due);
      update public.transactions t set occurred_on = moved.due where t.id = moved.id;
      delete from public.skipped_recurring_dates s where s.recurring_item_id = new.id and s.moved_transaction = moved.id;
    end loop;
  end if;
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

drop trigger sync_future_recurring on public.recurring_items;
create trigger sync_future_recurring after update of name, type, amount, day_of_month, category_id, payment_method_id, memo, frequency, start_date, end_date, max_count, active, auto_create, ahead_months, shift_holidays
  on public.recurring_items for each row execute function public.sync_future_recurring();

create or replace function public.ingest_import(target_ledger uuid, target_owner uuid, source_value text, raw_value text, hash_value text, amount_value bigint, date_value date, merchant_value text, type_value text, category_value uuid, payment_value uuid, rule_value uuid, auto_value boolean, received_value timestamptz, app_value text) returns text language plpgsql security definer set search_path='' as $$
declare candidate uuid; new_item uuid; new_tx uuid; event_time timestamptz := coalesce(received_value,now());
begin
 if not exists(select 1 from public.ledger_members where ledger_id=target_ledger and user_id=target_owner) then raise exception 'Access denied'; end if;
 if app_value is not null and length(app_value)>200 then raise exception 'Invalid app'; end if;
 perform pg_advisory_xact_lock(hashtextextended(target_ledger::text,0));
 if exists(select 1 from public.imports where ledger_id=target_ledger and owner_id=target_owner and dedupe_hash=hash_value) then return 'duplicate'; end if;
 -- Match only across SMS and push; preserve repeated same-channel purchases.
 if source_value in ('sms','notification') and amount_value is not null and type_value is not null and exists(
   select 1 from public.imports i where i.ledger_id=target_ledger and i.owner_id=target_owner
   and i.source in ('sms','notification') and i.source<>source_value and i.amount=amount_value and i.type=type_value
   and i.received_at between event_time-interval '10 minutes' and event_time+interval '10 minutes'
   and (nullif(trim(i.merchant),'') is null or nullif(trim(merchant_value),'') is null or regexp_replace(lower(i.merchant),'\s','','g')=regexp_replace(lower(merchant_value),'\s','','g'))
 ) then return 'duplicate'; end if;
 candidate := public._matching_transaction(target_ledger,amount_value,type_value,date_value,payment_value);
 insert into public.imports(ledger_id,owner_id,source,raw_text,dedupe_hash,amount,occurred_on,merchant,type,category_id,payment_method_id,rule_id,duplicate_of,received_at,app_name)
 values(target_ledger,target_owner,source_value,raw_value,hash_value,amount_value,date_value,merchant_value,type_value,category_value,payment_value,rule_value,candidate,event_time,app_value) returning id into new_item;
 if auto_value and candidate is null and amount_value is not null and date_value is not null and type_value is not null then
   insert into public.transactions(ledger_id,type,amount,occurred_on,category_id,payment_method_id,merchant,memo,created_by,source) values(target_ledger,type_value,amount_value,date_value,category_value,payment_value,merchant_value,coalesce(merchant_value,''),target_owner,'import') returning id into new_tx;
   update public.imports set status='accepted',transaction_id=new_tx where id=new_item;
   return 'accepted';
 end if;
 return 'pending';
end $$;

create or replace function public.merge_import(item_id uuid, target_transaction uuid) returns uuid language plpgsql security definer set search_path='' as $$
declare item public.imports%rowtype; target public.transactions%rowtype;
begin
 select * into item from public.imports where id=item_id and (owner_id=auth.uid() or shared_at is not null) for update;
 if item.id is null or not public.is_ledger_member(item.ledger_id) then raise exception 'Access denied'; end if;
 if item.status <> 'pending' or item.duplicate_of is distinct from target_transaction then raise exception 'Invalid duplicate'; end if;
 select * into target from public.transactions where id=target_transaction and ledger_id=item.ledger_id for update;
 if target.id is null or target.amount is distinct from item.amount or target.type is distinct from item.type or item.occurred_on is null or not public._same_payment(target.id,target.recurring_item_id,target.occurred_on,item.occurred_on) or exists(select 1 from public.imports where transaction_id=target.id) then raise exception 'Transaction unavailable'; end if;
 update public.transactions set payment_method_id=coalesce(payment_method_id,item.payment_method_id), merchant=coalesce(nullif(merchant,''),item.merchant), source='import' where id=target.id;
 -- 반복 결제는 실제로 돈이 나간 날로 맞춘다. 알림을 직접 확인했으니 자동 등록 알림은 보내지 않는다
 if target.recurring_item_id is not null then
   update public.transactions t set notice_due=false, occurred_on=case when exists(select 1 from public.transactions o where o.recurring_item_id=target.recurring_item_id and o.occurred_on=item.occurred_on and o.id<>target.id) then t.occurred_on else item.occurred_on end where t.id=target.id;
 end if;
 update public.imports set status='accepted',transaction_id=target.id where id=item.id;
 return target.id;
end $$;

-- 며칠 늦게 와서 짝을 못 찾은 채 기다리는 알림도 다시 찾는다
update public.imports i set duplicate_of = public._matching_transaction(i.ledger_id, i.amount, i.type, i.occurred_on, i.payment_method_id)
  where i.status = 'pending' and i.duplicate_of is null and i.amount is not null and i.type is not null and i.occurred_on is not null;
