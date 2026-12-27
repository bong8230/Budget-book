-- 실수로 무시한 알림을 확인 대기로 되돌린다. 알림을 받은 사람만 할 수 있고, 원문이 지워진(30일 지난) 것은 되돌리지 못한다
create function public.restore_import(item_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  item public.imports%rowtype;
  still_shared boolean;
begin
  select * into item from public.imports where id = item_id and owner_id = auth.uid() for update;
  if item.id is null or not public.is_ledger_member(item.ledger_id) then raise exception 'Access denied'; end if;
  if item.status <> 'ignored' or item.raw_text is null then raise exception 'Not restorable'; end if;
  -- 무시한 뒤 카드 공유를 껐거나 직접 부탁했던 것이면 나만 보게 되돌린다
  still_shared := item.auto_shared and exists (
    select 1 from public.import_shares s where s.payment_method_id = item.payment_method_id and s.owner_id = item.owner_id);
  update public.imports set status = 'pending', processed_at = null,
    shared_at = case when still_shared then item.shared_at end, auto_shared = still_shared
    where id = item.id;
end $$;
revoke all on function public.restore_import(uuid) from public, anon;
grant execute on function public.restore_import(uuid) to authenticated;
