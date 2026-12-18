create table public.transaction_trash (
  id uuid primary key,
  ledger_id uuid not null references public.ledgers on delete cascade,
  data jsonb not null,
  import_id uuid,
  duplicate_import_ids uuid[] not null default '{}',
  deleted_by uuid references auth.users on delete set null,
  deleted_at timestamptz not null default now()
);
create index transaction_trash_ledger_date on public.transaction_trash (ledger_id, deleted_at desc, id);
create index transaction_trash_expiry on public.transaction_trash (deleted_at);
alter table public.transaction_trash enable row level security;
revoke all on public.transaction_trash from public, anon, authenticated, service_role;
grant select (id, ledger_id, data, deleted_by, deleted_at) on public.transaction_trash to authenticated;
create policy trash_members_read on public.transaction_trash for select to authenticated
  using (public.is_ledger_member(ledger_id) and deleted_at > now() - interval '30 days');

-- Direct deletes would bypass recovery. Plan cancellation still uses its own definer RPC.
drop policy transaction_delete on public.transactions;
revoke delete, truncate on public.transactions from public, anon, authenticated;

-- Only the occurrence key survives permanent deletion, until its schedule is removed.
create table public.skipped_recurring_dates (
  recurring_item_id uuid references public.recurring_items on delete cascade,
  occurred_on date,
  primary key (recurring_item_id, occurred_on)
);
alter table public.skipped_recurring_dates enable row level security;
revoke all on public.skipped_recurring_dates from public, anon, authenticated, service_role;

create function public.trash_transaction(id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  original public.transactions%rowtype;
  linked_import uuid;
  duplicates uuid[];
begin
  select t.* into original from public.transactions t
    where t.id = $1 and public.is_ledger_member(t.ledger_id) for update;
  if not found then raise exception 'Transaction unavailable'; end if;

  if original.recurring_item_id is not null then
    -- Serialize with the generator's FOR UPDATE lock on this schedule.
    perform 1 from public.recurring_items r where r.id = original.recurring_item_id for update;
    insert into public.skipped_recurring_dates values (original.recurring_item_id, original.occurred_on)
      on conflict do nothing;
  end if;

  update public.imports i set transaction_id = null
    where i.ledger_id = original.ledger_id and i.transaction_id = original.id returning i.id into linked_import;
  with detached as (
    update public.imports i set duplicate_of = null
      where i.ledger_id = original.ledger_id and i.duplicate_of = original.id returning i.id
  ) select array(select detached.id from detached) into duplicates;

  insert into public.transaction_trash (id, ledger_id, data, import_id, duplicate_import_ids, deleted_by)
    values (original.id, original.ledger_id, to_jsonb(original), linked_import, duplicates, auth.uid());
  delete from public.transactions t where t.id = original.id;
end $$;

create function public.restore_transaction(id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  entry public.transaction_trash%rowtype;
  original public.transactions%rowtype;
  conflict_name text;
begin
  delete from public.transaction_trash t
    where t.id = $1 and public.is_ledger_member(t.ledger_id) and t.deleted_at > now() - interval '30 days'
    returning t.* into entry;
  if not found then raise exception 'Trash entry unavailable'; end if;
  original := jsonb_populate_record(null::public.transactions, entry.data);

  select m.user_id into original.created_by from public.ledger_members m
    where m.ledger_id = entry.ledger_id and m.user_id = original.created_by for key share;
  select c.id into original.category_id from public.categories c
    where c.ledger_id = entry.ledger_id and c.id = original.category_id for key share;
  select p.id into original.payment_method_id from public.payment_methods p
    where p.ledger_id = entry.ledger_id and p.id = original.payment_method_id for key share;
  select p.id into original.installment_plan_id from public.installment_plans p
    where p.ledger_id = entry.ledger_id and p.id = original.installment_plan_id for key share;
  if original.installment_plan_id is null then original.installment_no := null; end if;
  select r.id into original.recurring_item_id from public.recurring_items r
    where r.ledger_id = entry.ledger_id and r.id = original.recurring_item_id for update;

  insert into public.transactions select original.*;
  delete from public.skipped_recurring_dates s
    where s.recurring_item_id = original.recurring_item_id and s.occurred_on = original.occurred_on;
  update public.imports i set transaction_id = entry.id
    where i.ledger_id = entry.ledger_id and i.id = entry.import_id and i.transaction_id is null;
  update public.imports i set duplicate_of = entry.id
    where i.ledger_id = entry.ledger_id and i.id = any(entry.duplicate_import_ids) and i.duplicate_of is null
      and (i.status = 'pending' or i.transaction_id = entry.id);
exception when unique_violation then
  get stacked diagnostics conflict_name = constraint_name;
  if conflict_name = 'transactions_installment_number_key' then
    raise exception 'Installment already exists' using errcode = 'PT409';
  elsif conflict_name = 'transactions_recurring_date_key' then
    raise exception 'Recurring date already exists' using errcode = 'PT409';
  end if;
  raise;
end $$;

create function public.purge_transaction(id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.transaction_trash t where t.id = $1 and public.is_ledger_member(t.ledger_id);
  if not found then raise exception 'Trash entry unavailable'; end if;
end $$;

create function public.purge_expired_transaction_trash() returns bigint
language plpgsql security definer set search_path = '' as $$
declare affected bigint;
begin
  delete from public.transaction_trash where deleted_at <= now() - interval '30 days';
  get diagnostics affected = row_count;
  return affected;
end $$;

revoke all on function public.trash_transaction(uuid), public.restore_transaction(uuid),
  public.purge_transaction(uuid), public.purge_expired_transaction_trash() from public, anon, authenticated, service_role;
grant execute on function public.trash_transaction(uuid), public.restore_transaction(uuid),
  public.purge_transaction(uuid) to authenticated;
grant execute on function public.purge_expired_transaction_trash() to service_role;

create or replace function public._generate_due_recurring(target_ledger uuid, until_date date) returns table(transaction_id uuid, ledger_id uuid, item_name text, amount bigint, occurred_on date)
language plpgsql security definer set search_path='' as $$
#variable_conflict use_column
declare item public.recurring_items%rowtype; due date; creator uuid; created_id uuid;
begin
 if until_date is null or until_date>(now() at time zone 'Asia/Seoul')::date then raise exception 'Invalid due date'; end if;
 for item in select r.* from public.recurring_items r where r.active and r.auto_create and (target_ledger is null or r.ledger_id=target_ledger) and r.start_date<=until_date order by r.id for update loop
   select m.user_id into creator from public.ledger_members m where m.ledger_id=item.ledger_id order by (m.role='owner') desc,m.joined_at,m.user_id limit 1;
   if creator is null then continue; end if;
   for due in
     with candidates as (
       select case when item.frequency='weekly' then item.start_date+n*7
         else ((date_trunc('month',item.start_date)::date + make_interval(months => case when item.frequency='yearly' then n*12 else n end))::date
           + least(case when item.frequency='yearly' then extract(day from item.start_date)::integer else item.day_of_month end,
             extract(day from ((date_trunc('month',item.start_date)::date + make_interval(months => case when item.frequency='yearly' then n*12 else n end))::date + interval '1 month - 1 day'))::integer)-1) end as d
       from generate_series(0,case when item.frequency='weekly' then (until_date-item.start_date)/7 when item.frequency='yearly' then extract(year from age(until_date,item.start_date))::integer+1 else (extract(year from until_date)::integer-extract(year from item.start_date)::integer)*12+extract(month from until_date)::integer-extract(month from item.start_date)::integer end) n
     ), valid as (select d,row_number() over(order by d) ordinal from candidates where d>=item.start_date and d<=until_date and (item.end_date is null or d<=item.end_date))
     select d from valid where item.max_count is null or ordinal<=item.max_count order by d
   loop
     continue when exists (
       select 1 from public.skipped_recurring_dates s
       where s.recurring_item_id = item.id and s.occurred_on = due
     );
     created_id := null;
     insert into public.transactions(ledger_id,type,amount,occurred_on,category_id,payment_method_id,merchant,memo,created_by,recurring_item_id)
     values(item.ledger_id,item.type,item.amount,due,item.category_id,item.payment_method_id,item.name,item.name,creator,item.id)
     on conflict(recurring_item_id,occurred_on) where recurring_item_id is not null do nothing returning id into created_id;
     if created_id is not null then
       insert into public.recurring_notification_outbox(transaction_id,ledger_id,item_name,amount) values(created_id,item.ledger_id,item.name,item.amount);
       transaction_id:=created_id; ledger_id:=item.ledger_id; item_name:=item.name; amount:=item.amount; occurred_on:=due; return next;
     end if;
   end loop;
 end loop;
end $$;
