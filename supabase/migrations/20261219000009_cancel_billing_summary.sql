-- 1) 결제 취소 알림: 원래 지출을 휴지통으로 옮기거나, 아직 등록하지 않은 원래 알림을 함께 무시한다
create function public.cancel_payment(item_id uuid, target_transaction uuid default null, target_import uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  item public.imports%rowtype;
begin
  select * into item from public.imports where id = item_id and owner_id = auth.uid() for update;
  if item.id is null or not public.is_ledger_member(item.ledger_id) then raise exception 'Access denied'; end if;
  if item.status <> 'pending' or item.raw_text !~ '취소' or item.amount is null then raise exception 'Not a cancellation'; end if;
  if (target_transaction is null) = (target_import is null) then raise exception 'Choose one target'; end if;

  if target_transaction is not null then
    perform 1 from public.transactions t
      where t.id = target_transaction and t.ledger_id = item.ledger_id and t.type = 'expense'
        and t.amount = item.amount and t.installment_plan_id is null for update;
    if not found then raise exception 'Transaction unavailable'; end if;
    perform public.trash_transaction(target_transaction);
  else
    update public.imports i set status = 'ignored'
      where i.id = target_import and i.id <> item.id and i.ledger_id = item.ledger_id and i.owner_id = item.owner_id
        and i.status = 'pending' and i.type = 'expense' and i.amount = item.amount;
    if not found then raise exception 'Import unavailable'; end if;
  end if;
  update public.imports set status = 'ignored' where id = item.id;
end $$;
revoke all on function public.cancel_payment(uuid, uuid, uuid) from public, anon;
grant execute on function public.cancel_payment(uuid, uuid, uuid) to authenticated;

-- 2) 카드 결제 예정액: 결제일과 이용 기간 마지막 날. 31 은 말일로 쓴다
alter table public.payment_methods
  add column billing_day smallint check (billing_day between 1 and 31),
  add column billing_cutoff_day smallint check (billing_cutoff_day between 1 and 31),
  add constraint payment_methods_billing_pair check ((billing_day is null) = (billing_cutoff_day is null)),
  add constraint payment_methods_billing_card check (billing_day is null or kind = 'card');

-- 3) 한 달 결산 알림을 한 번만 보내기 위한 기록. 서버만 쓴다
create table public.monthly_summaries (
  ledger_id uuid not null references public.ledgers(id) on delete cascade,
  month date not null check (extract(day from month) = 1),
  sent_at timestamptz not null default now(),
  primary key (ledger_id, month)
);
alter table public.monthly_summaries enable row level security;
revoke all on public.monthly_summaries from public, anon, authenticated;
grant select, insert, delete on public.monthly_summaries to service_role;
