-- 지출내역(무엇: 가스비)과 메모(어디·자세히: 코원에너지서비스)를 나눈다.
-- title 이 null 이면 "정하지 않음"이라 아래 트리거가 채운다. ''는 사용자가 비워 둔 것이라 그대로 둔다.
alter table public.transactions add column title text check (length(title) <= 200);
alter table public.recurring_items add column memo text not null default '' check (length(memo) <= 200);

-- 이 가게를 최근에 어떤 이름으로 적었는지. 최근 3건이 모두 같을 때만 믿는다 (쿠팡처럼 살 때마다 다른 가게는 null)
create function public.learned_title(target_ledger uuid, shop text) returns text
language sql stable security invoker set search_path = '' as $$
  select case when count(distinct recent.title) = 1 then min(recent.title) end
  from (
    select t.title from public.transactions t
    where t.ledger_id = target_ledger and nullif(trim(shop), '') is not null and t.title <> ''
      and (lower(trim(t.merchant)) = lower(trim(shop)) or lower(trim(t.memo)) = lower(trim(shop)))
    order by t.occurred_on desc, t.created_at desc, t.id desc limit 3
  ) recent
$$;
revoke all on function public.learned_title(uuid, text) from public, anon;
grant execute on function public.learned_title(uuid, text) to authenticated, service_role;

-- 자동 등록, 할부, 반복, 휴지통 복구처럼 내역을 만드는 DB 함수는 memo 한 칸만 안다. 넣을 때 여기서 나눈다
create function public.fill_transaction_title() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare
  shop text := trim(coalesce(new.merchant, ''));
  sep integer := position(' · ' in new.memo);
begin
  if new.recurring_item_id is not null then
    new.title := left(new.memo, 200);
    new.memo := coalesce((select r.memo from public.recurring_items r where r.id = new.recurring_item_id), '');
  elsif sep > 0 then
    new.title := left(trim(left(new.memo, sep - 1)), 200);
    -- 이름이 칸보다 길면 잘린 글자가 없어지지 않게 메모를 그대로 둔다
    if sep <= 201 then new.memo := substr(new.memo, sep + 3); end if;
  elsif new.source = 'import' and shop <> '' then
    -- 가져온 내역: 상호명은 메모에 남기고, 이름은 사용자가 고친 값 → 전에 적은 이름 → 상호명 순서
    new.title := left(case when trim(new.memo) not in ('', shop) then trim(new.memo) else coalesce(public.learned_title(new.ledger_id, shop), shop) end, 200);
    new.memo := shop;
  else
    new.title := left(trim(new.memo), 200);
    if length(trim(new.memo)) <= 200 then new.memo := ''; end if;
  end if;
  return new;
end $$;
revoke all on function public.fill_transaction_title() from public, anon, authenticated, service_role;
create trigger fill_transaction_title before insert on public.transactions
  for each row when (new.title is null) execute function public.fill_transaction_title();

-- 이름으로도 찾도록 기존 함수에 title 을 더한다
create or replace function public.preview_rule(target_ledger uuid, search_keyword text) returns bigint language sql stable security invoker set search_path='' as $$
 select count(*) from public.transactions where ledger_id=target_ledger and length(trim(search_keyword))>0 and occurred_on >= current_date - 90
   and position(lower(search_keyword) in lower(concat_ws(' ',title,memo,merchant)))>0
$$;
create or replace function public.ai_query_transactions(target_ledger uuid, from_date date, to_date date, type_filter text default null, category_filter uuid default null, keyword text default null)
returns table(count bigint, income numeric, expense numeric, transfer numeric, rows jsonb)
language sql stable security invoker set search_path='' as $$
 with filtered as materialized (
   select t.* from public.transactions t where t.ledger_id=target_ledger and t.occurred_on between from_date and to_date
     and (type_filter is null or t.type=type_filter) and (category_filter is null or t.category_id=category_filter)
     and (nullif(trim(keyword),'') is null or position(lower(trim(keyword)) in lower(concat_ws(' ',t.title,t.memo,t.merchant)))>0)
 )
 select count(*)::bigint, coalesce(sum(amount) filter(where type='income'),0), coalesce(sum(amount) filter(where type='expense'),0), coalesce(sum(amount) filter(where type='transfer'),0),
   coalesce((select jsonb_agg(to_jsonb(limited) order by occurred_on desc, created_at desc, id desc) from (select * from filtered order by occurred_on desc,created_at desc,id desc limit 100) limited),'[]'::jsonb)
 from filtered
$$;
