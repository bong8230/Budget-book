-- "혹시 반복 결제인가요?" 에서 아니라고 한 이름. 가계부 구성원 모두에게 다시 추천하지 않는다
create table public.dismissed_suggestions (
  ledger_id uuid not null references public.ledgers on delete cascade,
  keyword text not null check (length(keyword) between 1 and 200),
  created_at timestamptz not null default now(),
  primary key (ledger_id, keyword)
);
alter table public.dismissed_suggestions enable row level security;
revoke all on public.dismissed_suggestions from public, anon, authenticated;
grant select, insert, delete on public.dismissed_suggestions to authenticated;
grant all on public.dismissed_suggestions to service_role;
create policy dismissed_suggestions_access on public.dismissed_suggestions for all to authenticated
  using (public.is_ledger_member(ledger_id)) with check (public.is_ledger_member(ledger_id));
