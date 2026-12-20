-- 확인 대기 한 건을 같은 가계부 사람에게 부탁하기. shared_at 이 있는 건만 다른 구성원이 보고 등록할 수 있다
alter table public.imports add column shared_at timestamptz;

alter policy imports_read on public.imports
  using ((owner_id = (select auth.uid()) or shared_at is not null) and public.is_ledger_member(ledger_id));

-- share=true: 받은 사람이 부탁한다. share=false: 받은 사람이 거두거나 부탁받은 사람이 돌려준다. 알림을 받은 사람을 돌려준다
create function public.share_import(item_id uuid, share boolean) returns uuid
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
  update public.imports set shared_at = case when share then now() end where id = item.id;
  return item.owner_id;
end $$;
revoke all on function public.share_import(uuid, boolean) from public, anon;
grant execute on function public.share_import(uuid, boolean) to authenticated;

create or replace function public.merge_import(item_id uuid, target_transaction uuid) returns uuid language plpgsql security definer set search_path='' as $$
declare item public.imports%rowtype; target public.transactions%rowtype;
begin
 select * into item from public.imports where id=item_id and (owner_id=auth.uid() or shared_at is not null) for update;
 if item.id is null or not public.is_ledger_member(item.ledger_id) then raise exception 'Access denied'; end if;
 if item.status <> 'pending' or item.duplicate_of is distinct from target_transaction then raise exception 'Invalid duplicate'; end if;
 select * into target from public.transactions where id=target_transaction and ledger_id=item.ledger_id for update;
 if target.id is null or target.amount is distinct from item.amount or target.type is distinct from item.type or item.occurred_on is null or abs(target.occurred_on-item.occurred_on)>1 or exists(select 1 from public.imports where transaction_id=target.id) then raise exception 'Transaction unavailable'; end if;
 update public.transactions set payment_method_id=coalesce(payment_method_id,item.payment_method_id), merchant=coalesce(nullif(merchant,''),item.merchant), source='import' where id=target.id;
 update public.imports set status='accepted',transaction_id=target.id where id=item.id;
 return target.id;
end $$;

-- 부탁받은 사람은 등록만 할 수 있고, 무시는 알림을 받은 사람만 한다
create or replace function public.resolve_import(item_id uuid, action text, item_type text default null, item_amount bigint default null, item_date date default null, item_category uuid default null, item_memo text default '', item_payment_method uuid default null, item_merchant text default null) returns uuid language plpgsql security definer set search_path='' as $$
declare item public.imports%rowtype; new_id uuid;
begin
 select * into item from public.imports where id=item_id and (owner_id=auth.uid() or (shared_at is not null and action='accept')) for update;
 if item.id is null or not public.is_ledger_member(item.ledger_id) then raise exception 'Access denied'; end if;
 if item.status <> 'pending' then raise exception 'Already processed'; end if;
 if action='ignore' then update public.imports set status='ignored' where id=item_id; return null; end if;
 if action <> 'accept' then raise exception 'Invalid action'; end if;
 insert into public.transactions(ledger_id,type,amount,occurred_on,category_id,payment_method_id,merchant,memo,created_by,source)
 values(item.ledger_id,coalesce(item_type,item.type),coalesce(item_amount,item.amount),coalesce(item_date,item.occurred_on),coalesce(item_category,item.category_id),coalesce(item_payment_method,item.payment_method_id),coalesce(item_merchant,item.merchant),coalesce(nullif(trim(item_memo),''),item.merchant,''),auth.uid(),'import') returning id into new_id;
 update public.imports set status='accepted',transaction_id=new_id where id=item_id;
 return new_id;
end $$;
