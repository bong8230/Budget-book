-- 배우자 화면에 삭제와 달 시작일 변경을 바로 알린다.
-- transactions 의 DELETE 이벤트에는 기본 키만 있어 ledger_id 필터에 걸리지 않으므로, 휴지통에 들어온 것을 신호로 쓴다
alter publication supabase_realtime add table public.transaction_trash, public.ledgers;
