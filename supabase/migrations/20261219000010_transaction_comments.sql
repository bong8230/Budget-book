-- 내역에 남기는 댓글. 휴지통에서 복구하면 댓글도 다시 보이도록 transactions 에 묶지 않고,
-- 내역이 완전히 지워진 댓글은 다음 댓글을 쓸 때 정리한다
create table public.transaction_comments (
  id uuid primary key default gen_random_uuid(),
  ledger_id uuid not null references public.ledgers(id) on delete cascade,
  transaction_id uuid not null,
  sender_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 200),
  created_at timestamptz not null default clock_timestamp()
);
create index transaction_comments_transaction_idx on public.transaction_comments (transaction_id, created_at);
create index transaction_comments_ledger_idx on public.transaction_comments (ledger_id);
create index transaction_comments_sender_idx on public.transaction_comments (sender_id, created_at desc);

alter table public.transaction_comments enable row level security;
revoke all on public.transaction_comments from public, anon, authenticated, service_role;
grant select on public.transaction_comments to authenticated;
create policy ledger_members_read_comments on public.transaction_comments for select to authenticated
  using (public.is_ledger_member(ledger_id));

create function public.add_transaction_comment(target_transaction uuid, message text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  sender uuid := auth.uid();
  cleaned text := btrim(regexp_replace(coalesce(message, ''), '\s+', ' ', 'g'));
  target_ledger uuid;
  comment_id uuid;
begin
  select t.ledger_id into target_ledger from public.transactions t where t.id = target_transaction;
  if sender is null or target_ledger is null or not public.is_ledger_member(target_ledger) then
    raise exception 'Access denied' using errcode = '42501';
  end if;
  if char_length(cleaned) not between 1 and 200 then raise exception 'INVALID_COMMENT' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended(sender::text, 10));
  if (select count(*) from public.transaction_comments
      where sender_id = sender and created_at > clock_timestamp() - interval '1 minute') >= 10 then
    raise exception 'RATE_LIMIT';
  end if;
  delete from public.transaction_comments c where c.ledger_id = target_ledger
    and not exists (select 1 from public.transactions t where t.id = c.transaction_id)
    and not exists (select 1 from public.transaction_trash t where t.id = c.transaction_id);
  insert into public.transaction_comments(ledger_id, transaction_id, sender_id, body)
    values (target_ledger, target_transaction, sender, cleaned) returning id into comment_id;
  return comment_id;
end $$;
revoke all on function public.add_transaction_comment(uuid, text) from public, anon, authenticated, service_role;
grant execute on function public.add_transaction_comment(uuid, text) to authenticated;
