-- 앱으로 보낸 알림 기록. 받은 사람만 30일 동안 본다
create table public.notices (
  id uuid primary key default gen_random_uuid(),
  ledger_id uuid not null,
  user_id uuid not null,
  title text not null,
  body text not null,
  url text not null,
  created_at timestamptz not null default now(),
  foreign key (ledger_id, user_id) references public.ledger_members(ledger_id, user_id) on delete cascade
);
create index notices_user_idx on public.notices (ledger_id, user_id, created_at desc);
alter table public.notices enable row level security;
revoke all on public.notices from public, anon, authenticated, service_role;
grant select on public.notices to authenticated;
grant select, insert, delete on public.notices to service_role;
create policy read_own_notices on public.notices for select to authenticated
  using (user_id = (select auth.uid()) and public.is_ledger_member(ledger_id));

-- 여러 조건으로 내역 찾기. null 인 조건은 보지 않는다. category_key 와 payment_key 는 id 이고 'none' 이면 비어 있는 것을 찾는다
create function public.find_transactions(target_ledger uuid, query text default null, from_date date default null, to_date date default null,
  kind text default null, category_key text default null, payment_key text default null, min_amount bigint default null, max_amount bigint default null,
  repeating boolean default null, author uuid default null, max_rows int default 300)
returns setof public.transactions
language sql stable security invoker set search_path = '' as $$
  with search as (select regexp_replace(lower(coalesce(query, '')), '[[:space:]]+', '', 'g') as term)
  select t.* from public.transactions t cross join search
  where t.ledger_id = target_ledger
    and (search.term = '' or position(search.term in regexp_replace(lower(concat_ws('', t.title, t.memo, t.merchant)), '[[:space:]]+', '', 'g')) > 0)
    and (from_date is null or t.occurred_on >= from_date)
    and (to_date is null or t.occurred_on <= to_date)
    and (kind is null or t.type = kind)
    and (category_key is null or coalesce(t.category_id::text, 'none') = category_key)
    and (payment_key is null or coalesce(t.payment_method_id::text, 'none') = payment_key)
    and (min_amount is null or t.amount >= min_amount)
    and (max_amount is null or t.amount <= max_amount)
    and (repeating is null or (t.recurring_item_id is not null) = repeating)
    and (author is null or t.created_by = author)
  order by t.occurred_on desc, t.occurred_time desc nulls last, t.created_at desc, t.id desc
  limit greatest(0, least(max_rows, 300))
$$;
revoke all on function public.find_transactions(uuid, text, date, date, text, text, text, bigint, bigint, boolean, uuid, int) from public, anon;
grant execute on function public.find_transactions(uuid, text, date, date, text, text, text, bigint, bigint, boolean, uuid, int) to authenticated;
