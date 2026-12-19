create table public.ledger_messages (
  id uuid primary key default gen_random_uuid(),
  ledger_id uuid not null references public.ledgers(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 100 and
    body = btrim(body, U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF')),
  created_at timestamptz not null default clock_timestamp()
);
create index ledger_messages_ledger_created_idx on public.ledger_messages (ledger_id, created_at desc, id desc);
create index ledger_messages_sender_created_idx on public.ledger_messages (sender_id, created_at desc);

alter table public.ledger_messages enable row level security;
revoke all on public.ledger_messages from public, anon, authenticated, service_role;
grant select on public.ledger_messages to authenticated;
create policy ledger_members_read_messages on public.ledger_messages for select to authenticated
  using (public.is_ledger_member(ledger_id));

create function public.send_ledger_message(target_ledger uuid, message text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  sender uuid := auth.uid();
  -- Match String.trim() even when the database locale classifies only ASCII whitespace.
  cleaned text := btrim(message, U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF');
  sent_at timestamptz;
  message_id uuid;
begin
  if sender is null or not public.is_ledger_member(target_ledger) then
    raise exception 'Access denied' using errcode = '42501';
  end if;
  if cleaned is null or char_length(cleaned) not between 1 and 100 then
    raise exception 'INVALID_MESSAGE' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(sender::text, 8));
  sent_at := clock_timestamp();
  if (select count(*) from public.ledger_messages
      where sender_id = sender and created_at > sent_at - interval '1 minute') >= 5 then
    raise exception 'RATE_LIMIT';
  end if;
  delete from public.ledger_messages where ledger_id = target_ledger and created_at < sent_at - interval '30 days';
  insert into public.ledger_messages(ledger_id, sender_id, body, created_at)
    values (target_ledger, sender, cleaned, sent_at) returning id into message_id;
  return message_id;
end $$;
revoke all on function public.send_ledger_message(uuid, text) from public, anon, authenticated, service_role;
grant execute on function public.send_ledger_message(uuid, text) to authenticated;
