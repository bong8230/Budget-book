-- 결제수단별 알림 공유: 내가 켠 카드의 결제 알림은 들어올 때부터 같은 가계부 사람이 함께 본다.
-- 내 폰에 온 알림에만 쓰는 설정이라 본인만 켜고 끌 수 있다
create table public.import_shares (
  payment_method_id uuid not null references public.payment_methods(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (payment_method_id, owner_id)
);
create index import_shares_owner_idx on public.import_shares (owner_id);
alter table public.import_shares enable row level security;
revoke all on public.import_shares from public, anon, authenticated;
grant select on public.import_shares to authenticated;
create policy import_shares_read on public.import_shares for select to authenticated using (owner_id = (select auth.uid()));

alter table public.imports
  add column auto_shared boolean not null default false,
  add constraint imports_auto_shared_check check (not auto_shared or shared_at is not null);

-- 입금·이체와 결제 취소는 공유하지 않는다
create function public.share_card_import() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.shared_at is null and new.payment_method_id is not null and new.status = 'pending'
    and coalesce(new.type, 'expense') = 'expense' and coalesce(new.raw_text, '') !~ '취소'
    and exists (select 1 from public.import_shares s where s.payment_method_id = new.payment_method_id and s.owner_id = new.owner_id)
    and exists (select 1 from public.ledger_members m where m.ledger_id = new.ledger_id and m.user_id <> new.owner_id)
  then
    new.shared_at := now();
    new.auto_shared := true;
  end if;
  return new;
end $$;
revoke all on function public.share_card_import() from public, anon, authenticated;
create trigger share_card_import before insert on public.imports for each row execute function public.share_card_import();

-- 켜거나 끌 때 지금 대기 중인 알림도 함께 바꾼다. 그대로면 아무것도 하지 않아, 돌려받은 건이 다시 공유되지 않는다
create function public.set_import_sharing(method_id uuid, share boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  target_ledger uuid;
begin
  select p.ledger_id into target_ledger from public.payment_methods p where p.id = method_id;
  if me is null or target_ledger is null or not public.is_ledger_member(target_ledger) then raise exception 'Access denied'; end if;
  if share then
    insert into public.import_shares(payment_method_id, owner_id) values (method_id, me) on conflict do nothing;
    if not found then return; end if;
    update public.imports i set shared_at = now(), auto_shared = true
      where i.ledger_id = target_ledger and i.owner_id = me and i.payment_method_id = method_id and i.status = 'pending'
        and i.shared_at is null and coalesce(i.type, 'expense') = 'expense' and i.raw_text !~ '취소'
        and exists (select 1 from public.ledger_members m where m.ledger_id = target_ledger and m.user_id <> me);
  else
    delete from public.import_shares s where s.payment_method_id = method_id and s.owner_id = me;
    if not found then return; end if;
    update public.imports i set shared_at = null, auto_shared = false
      where i.ledger_id = target_ledger and i.owner_id = me and i.payment_method_id = method_id and i.status = 'pending' and i.auto_shared;
  end if;
end $$;
revoke all on function public.set_import_sharing(uuid, boolean) from public, anon;
grant execute on function public.set_import_sharing(uuid, boolean) to authenticated;

create or replace function public.share_import(item_id uuid, share boolean) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  item public.imports%rowtype;
begin
  select * into item from public.imports
    where id = item_id and (owner_id = auth.uid() or shared_at is not null) for update;
  if item.id is null or not public.is_ledger_member(item.ledger_id) then raise exception 'Access denied'; end if;
  if item.status <> 'pending' then raise exception 'Already processed'; end if;
  if share is null or share = (item.shared_at is not null) then raise exception 'Nothing to change'; end if;
  if share then
    if item.raw_text ~ '취소' then raise exception 'Cancellation cannot be shared'; end if;
    if not exists (select 1 from public.ledger_members m where m.ledger_id = item.ledger_id and m.user_id <> item.owner_id) then
      raise exception 'No one to share with';
    end if;
  end if;
  update public.imports set shared_at = case when share then now() end, auto_shared = false where id = item.id;
  return item.owner_id;
end $$;
