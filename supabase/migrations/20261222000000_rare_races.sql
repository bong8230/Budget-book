-- 1) 한 달 결산: 보내기 시작한 기록(sent_at)과 실제로 보낸 기록(delivered_at)을 나눈다.
--    보내다가 서버가 멈추면 delivered_at 이 비어 있어 다음 날 다시 보낸다
alter table public.monthly_summaries add column delivered_at timestamptz;
update public.monthly_summaries set delivered_at = sent_at;
grant update (sent_at, delivered_at) on public.monthly_summaries to service_role;

-- 2) 댓글을 다는 동안 내역을 지울 수 없게 잠근다. 먼저 지워졌으면 댓글을 거절한다
create or replace function public.add_transaction_comment(target_transaction uuid, message text) returns uuid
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
  -- 가계부를 지우는 쪽과 같은 순서(가계부, 내역)로 잠가 서로 기다리다 멈추지 않게 한다
  perform 1 from public.ledgers l where l.id = target_ledger for key share;
  perform 1 from public.transactions t where t.id = target_transaction for key share;
  if not found then raise exception 'Access denied' using errcode = '42501'; end if;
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
