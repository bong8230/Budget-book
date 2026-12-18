-- 내역의 시간 (한국 시간). 모르면 null. 예전에 가져온 내역은 메모 안의 시간을 그대로 보여 주고, 수정해서 저장할 때 이 칸으로 옮긴다
alter table public.transactions add column occurred_time time(0);
