create function public.search_transactions(target_ledger uuid, query text, max_rows int)
returns setof public.transactions
language sql stable security invoker set search_path = '' as $$
  with search as (select regexp_replace(lower(query), '[[:space:]]+', '', 'g') as term)
  select t.* from public.transactions t cross join search
  where t.ledger_id = target_ledger and search.term <> ''
    and position(search.term in regexp_replace(lower(concat_ws('', t.title, t.memo, t.merchant)), '[[:space:]]+', '', 'g')) > 0
  order by t.occurred_on desc, t.occurred_time desc nulls last, t.created_at desc, t.id desc
  limit greatest(0, least(max_rows, 300))
$$;
revoke all on function public.search_transactions(uuid, text, int) from public, anon;
grant execute on function public.search_transactions(uuid, text, int) to authenticated;
