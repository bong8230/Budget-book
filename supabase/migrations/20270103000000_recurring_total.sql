-- 할부금처럼 정해진 횟수를 내는 반복의 총 횟수. 끝나는 날은 end_date 가 정하고, 이 값은 몇 회차인지 보여 줄 때만 쓴다
alter table public.recurring_items add column total_count integer check (total_count between 1 and 600);
