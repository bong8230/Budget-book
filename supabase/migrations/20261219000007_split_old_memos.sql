-- 예전 내역의 "쿠팡 · 생활비 · 신용카드"에서 맨 앞만 지출내역으로 옮긴다. 나머지 글자는 메모에 그대로 둔다.
-- 새 앱이 배포된 뒤에 적용한다. 되돌릴 수 있게 원래 값을 남긴다.
create table public.transaction_memo_backup (
  -- 휴지통으로 옮겨도 남아 있도록 거래와 묶지 않는다
  id uuid primary key,
  ledger_id uuid not null references public.ledgers on delete cascade,
  memo text not null,
  saved_at timestamptz not null default now()
);
alter table public.transaction_memo_backup enable row level security;
revoke all on public.transaction_memo_backup from public, anon, authenticated;

insert into public.transaction_memo_backup (id, ledger_id, memo) select id, ledger_id, memo from public.transactions where title is null;

update public.transactions set
  title = left(trim(split_part(memo, ' · ', 1)), 200),
  memo = case
    -- 이름이 칸보다 길면 잘린 글자가 없어지지 않게 메모를 그대로 둔다
    when length(trim(split_part(memo, ' · ', 1))) > 200 then memo
    when position(' · ' in memo) > 0 then substr(memo, position(' · ' in memo) + 3)
    -- 이름을 직접 고친 가져온 내역은 원래 상호명을 메모에 살린다 (피시방 ← 피씨온)
    when trim(coalesce(merchant, '')) not in ('', trim(memo)) then trim(merchant)
    else ''
  end
where title is null;
