-- 달 시작일 (가계부 공통). 기존 가계부는 1일로 그대로 동작한다
alter table public.ledgers add column month_start_day smallint not null default 1 check(month_start_day between 1 and 28);

-- 그 날짜가 속한 달의 1일. lib/period.ts 의 periodOf 와 같은 규칙
create function public.ledger_month(day date, start_day integer) returns date
language sql immutable set search_path='' as $$
 select (date_trunc('month', day)::date
   + make_interval(months => (case when extract(day from day) >= start_day then 0 else -1 end) + (case when start_day > 15 then 1 else 0 end)))::date
$$;
revoke all on function public.ledger_month(date,integer) from public,anon,authenticated;

create function public.set_month_start_day(target_ledger uuid, start_day integer) returns void
language plpgsql security definer set search_path='' as $$
begin
 if not public.is_ledger_member(target_ledger) then raise exception 'Access denied'; end if;
 if start_day is null or start_day not between 1 and 28 then raise exception 'Invalid start day'; end if;
 update public.ledgers set month_start_day=start_day where id=target_ledger;
end $$;
revoke all on function public.set_month_start_day(uuid,integer) from public,anon;
grant execute on function public.set_month_start_day(uuid,integer) to authenticated;

-- AI 한도도 같은 달을 쓴다 (달 계산 외에는 이전 정의와 같다)
create or replace function public.reserve_ai_budget(target_ledger uuid, target_user uuid, reserve_krw integer, cap_krw integer) returns uuid
language plpgsql security definer set search_path='' as $$
declare today date := (now() at time zone 'Asia/Seoul')::date; start_day integer; current_month date;
 budget numeric; expense numeric; actual_cap numeric; used_amount numeric; result uuid;
begin
 if target_user is null or not exists(select 1 from public.ledger_members where ledger_id=target_ledger and user_id=target_user) then raise exception 'Access denied'; end if;
 if reserve_krw is null or reserve_krw<=0 or cap_krw is null or cap_krw<=0 then return null; end if;
 select month_start_day into start_day from public.ledgers where id=target_ledger for update;
 current_month:=public.ledger_month(today,start_day);
 select amount into budget from public.monthly_budgets where ledger_id=target_ledger and month=current_month;
 if budget is null then return null; end if;
 -- 이번 달은 오늘을 포함하므로, 시작일은 오늘 또는 지난달의 start_day 이다
 select coalesce(sum(amount),0) into expense from public.transactions
  where ledger_id=target_ledger and type='expense' and public.ledger_month(occurred_on,start_day)=current_month
    and occurred_on between today-31 and today+31;
 actual_cap:=floor(greatest(0,budget-expense)/10);
 select coalesce(sum(case when status='settled' then cost_krw else reserved_krw end),0) into used_amount from public.ai_usage where ledger_id=target_ledger and month=current_month;
 if used_amount+reserve_krw>least(actual_cap,cap_krw) then return null; end if;
 insert into public.ai_usage(ledger_id,user_id,month,status,reserved_krw) values(target_ledger,target_user,current_month,'reserved',reserve_krw) returning id into result;
 return result;
end $$;

-- 혼자 쓰는 가계부에 기기 토큰·푸시 구독·가져온 알림이 있으면 탈퇴가 외래 키로 막히던 문제.
-- 먼저 지우는 세 줄을 공통으로 옮겼고 나머지는 이전 정의와 같다
create or replace function public.cleanup_deleted_user() returns trigger language plpgsql security definer set search_path='' as $$
declare entry record; successor uuid;
begin
 for entry in select ledger_id from public.ledger_members where user_id=old.id loop
   perform pg_advisory_xact_lock(hashtextextended(entry.ledger_id::text,0));
   select user_id into successor from public.ledger_members where ledger_id=entry.ledger_id and user_id<>old.id order by joined_at,user_id limit 1;
   delete from public.imports where ledger_id=entry.ledger_id and owner_id=old.id;
   delete from public.device_tokens where ledger_id=entry.ledger_id and owner_id=old.id;
   delete from public.push_subscriptions where ledger_id=entry.ledger_id and owner_id=old.id;
   if successor is null then
     delete from public.ledgers where id=entry.ledger_id;
   else
     update public.payment_methods set owner_id=null where ledger_id=entry.ledger_id and owner_id=old.id;
     update public.transactions set created_by=null where ledger_id=entry.ledger_id and created_by=old.id;
     update public.rules set created_by=null where ledger_id=entry.ledger_id and created_by=old.id;
     update public.ledgers set created_by=null where id=entry.ledger_id and created_by=old.id;
     update public.ledger_members set role='owner' where ledger_id=entry.ledger_id and user_id=successor;
     delete from public.ledger_members where ledger_id=entry.ledger_id and user_id=old.id;
   end if;
 end loop;
 return old;
end $$;
