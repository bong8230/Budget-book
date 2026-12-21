-- 확인 대기에서 '앞으로도 무시'로 막은 알림. 막은 사람의 폰으로 들어오는 알림에만 쓴다
create table public.import_blocks (
  id uuid primary key default gen_random_uuid(),
  ledger_id uuid not null,
  owner_id uuid not null default auth.uid(),
  kind text not null check (kind in ('sender', 'shape')),
  app_name text check (length(app_name) <= 200),
  value text not null check (length(value) between 1 and 2000),
  label text not null check (length(label) between 1 and 200),
  created_at timestamptz not null default now(),
  foreign key (ledger_id, owner_id) references public.ledger_members(ledger_id, user_id) on delete cascade,
  unique nulls not distinct (ledger_id, owner_id, kind, app_name, value)
);
alter table public.import_blocks enable row level security;
create policy import_blocks_read on public.import_blocks for select to authenticated
  using (owner_id = auth.uid() and public.is_ledger_member(ledger_id));
create policy import_blocks_add on public.import_blocks for insert to authenticated
  with check (owner_id = auth.uid() and public.is_ledger_member(ledger_id));
create policy import_blocks_remove on public.import_blocks for delete to authenticated
  using (owner_id = auth.uid());
revoke all on public.import_blocks from anon;
revoke update on public.import_blocks from authenticated;
