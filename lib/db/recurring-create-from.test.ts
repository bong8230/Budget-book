import { PGlite } from "@electric-sql/pglite";
import { readFile, readdir } from "node:fs/promises";
import { afterAll, beforeAll, expect, it } from "vitest";

const db = new PGlite();
const owner = "10000000-0000-0000-0000-000000000001";
let ledger: string;

beforeAll(async () => {
  await db.exec(`
    create role authenticated; create role anon; create role service_role bypassrls;
    create schema auth;
    create table auth.users(id uuid primary key, email text);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    grant usage on schema public,auth to authenticated,service_role;
    alter default privileges in schema public grant all on tables to authenticated,service_role;
    alter default privileges in schema public grant execute on functions to anon,authenticated,service_role;
    create publication supabase_realtime;
  `);
  for (const file of (await readdir("supabase/migrations")).sort()) {
    if (file.endsWith(".sql")) await db.exec((await readFile(`supabase/migrations/${file}`, "utf8")).replace("create extension if not exists pgcrypto with schema extensions;", ""));
  }
  await db.exec(`insert into auth.users values ('${owner}','a@example.com')`);
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub','${owner}',false)`);
  ledger = (await db.query<{ id: string }>("select public.create_ledger('가족') id")).rows[0].id;
}, 30000);
afterAll(() => db.close());

const days = async (until: string) =>
  (await db.query<{ day: string }>("select occurred_on::text as day from generate_due_recurring($1,$2) order by 1", [ledger, until])).rows.map((row) => row.day);

it("시작일을 지난 날짜로 바꿔도 지난 회차는 만들지 않고, 횟수는 시작일부터 센다", async () => {
  await db.query(
    "insert into recurring_items(ledger_id,name,keyword,type,amount,day_of_month,start_date,max_count,create_from,ahead_months) values ($1,'할부','할부','expense',1000,20,'2024-12-20',24,'2024-12-20',0)",
    [ledger],
  );
  expect(await days("2024-12-20")).toEqual(["2024-12-20"]);

  await db.exec("update recurring_items set start_date='2024-04-28', day_of_month=28, create_from='2024-12-20'");
  expect(await days("2024-12-20")).toEqual([]);
  await db.exec("update recurring_items set start_date='2024-04-20', day_of_month=20, max_count=10, create_from='2024-12-20'");
  expect(await days("2024-12-20")).toEqual([]);

  // 4월이 1회차라 1월이 10회차로 마지막이다
  expect(await days("2025-03-31")).toEqual(["2025-01-20"]);
});

it("내역 입력 화면에서 만든 반복은 시작일부터 만든다", async () => {
  await db.exec("delete from recurring_items");
  await db.query("insert into recurring_items(ledger_id,name,keyword,type,amount,day_of_month,start_date,frequency,ahead_months) values ($1,'커피','커피','expense',1000,1,'2024-01-01','weekly',0)", [ledger]);
  expect(await days("2024-01-15")).toEqual(["2024-01-01", "2024-01-08", "2024-01-15"]);
});

// 트리거는 실제 오늘을 기준으로 앞으로 나갈 내역을 고르므로 여기부터는 오늘 날짜로 시험한다
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date());
const month = (offset: number, day: number) => new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 1 + offset, day)).toISOString().slice(0, 10);
const future = async () => (await db.query<{ day: string; amount: number; title: string }>("select occurred_on::text as day,amount::int,title from transactions where recurring_item_id is not null and occurred_on>$1 order by 1", [today])).rows;

it("가계부의 달 끝까지 미리 등록하고, 알림은 그 날짜가 됐을 때만 만든다", async () => {
  await db.exec("delete from recurring_items");
  await db.query("select set_month_start_day($1,25)", [ledger]);
  await db.query("insert into recurring_items(ledger_id,name,keyword,type,amount,day_of_month,start_date) values ($1,'보험','보험','expense',1000,26,'2025-01-26')", [ledger]);
  // 1월 20일은 12/25~1/24 달이라 3개월 뒤 달은 4월 24일에 끝난다
  expect(await days("2025-01-20")).toEqual(["2025-01-26", "2025-02-26", "2025-03-26"]);
  const queued = async () => {
    await db.exec("reset role");
    const count = (await db.query("select 1 from recurring_notification_outbox o join transactions t on t.id=o.transaction_id where t.title='보험'")).rows.length;
    await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub','${owner}',false)`);
    return count;
  };
  expect(await queued()).toBe(0);
  expect(await days("2025-01-26")).toEqual(["2025-04-26"]);
  expect(await queued()).toBe(1);
  await days("2025-01-26");
  expect(await queued()).toBe(1);
  // 이미 알린 내역을 뒤로 옮겨도 다시 알리지 않고, 앞으로 당긴 내역은 빠뜨리지 않는다
  await db.exec("update transactions set occurred_on='2025-01-28' where title='보험' and occurred_on='2025-01-26'");
  await db.exec("update transactions set occurred_on='2025-01-27' where title='보험' and occurred_on='2025-02-26'");
  await days("2025-01-29");
  expect(await queued()).toBe(2);
});

it("반복을 고치면 앞으로 나갈 내역이 바뀌고, 따로 고친 달과 지운 달은 그대로다", async () => {
  await db.exec("delete from recurring_items");
  await db.query("select set_month_start_day($1,1)", [ledger]);
  await db.query("insert into recurring_items(ledger_id,name,keyword,type,amount,day_of_month,start_date) values ($1,'월세','월세','expense',1000,10,$2)", [ledger, month(1, 10)]);
  await days(today);
  expect((await future()).map((t) => t.day)).toEqual([month(1, 10), month(2, 10), month(3, 10)]);

  await db.query("update transactions set amount=1500 where occurred_on=$1 and title='월세'", [month(2, 10)]);
  await db.exec("update recurring_items set amount=2000, name='새 월세'");
  expect(await future()).toEqual([
    { day: month(1, 10), amount: 2000, title: "새 월세" },
    { day: month(2, 10), amount: 1500, title: "새 월세" },
    { day: month(3, 10), amount: 2000, title: "새 월세" },
  ]);

  // 날짜를 옮긴 내역과 지운 내역은 원래 날짜에 다시 생기지 않는다
  await db.query("update transactions set occurred_on=$1 where occurred_on=$2 and title='새 월세'", [month(1, 12), month(1, 10)]);
  await db.query("select trash_transaction(id) from transactions where occurred_on=$1 and title='새 월세'", [month(3, 10)]);
  expect(await days(today)).toEqual([]);
  expect((await future()).map((t) => t.day)).toEqual([month(1, 12), month(2, 10)]);

  // 횟수를 늘려도 따로 고친 금액이 남는다
  await db.exec("update recurring_items set max_count=24");
  expect((await future()).map((t) => t.amount)).toEqual([2000, 1500]);
  await db.exec("update recurring_items set max_count=1");
  expect((await future()).map((t) => t.day)).toEqual([month(1, 12)]);
  await db.exec("update recurring_items set max_count=null, ahead_months=1");
  expect((await future()).map((t) => t.day)).toEqual([month(1, 12)]);
  // 옮긴 내역이 기간 밖이라 지워졌으면, 기간을 다시 늘렸을 때 원래 날짜에 생긴다
  await db.exec("update recurring_items set ahead_months=0");
  expect(await future()).toEqual([]);
  await db.exec("update recurring_items set ahead_months=1");
  await days(today);
  expect((await future()).map((t) => t.day)).toEqual([month(1, 10)]);
  await db.query("update recurring_items set day_of_month=15, start_date=$1, ahead_months=2", [month(1, 15)]);
  expect(await future()).toEqual([]);
  await days(today);
  expect((await future()).map((t) => t.day)).toEqual([month(1, 15), month(2, 15)]);

  await db.exec("delete from recurring_items");
  expect(await future()).toEqual([]);
});

it("반복이 있는 가계부도 지워진다", async () => {
  await db.query("insert into recurring_items(ledger_id,name,keyword,type,amount,day_of_month,start_date) values ($1,'월세','월세','expense',1000,10,$2)", [ledger, month(1, 10)]);
  await days(today);
  await db.exec("reset role");
  await db.query("delete from ledgers where id=$1", [ledger]);
  expect((await db.query("select 1 from transactions")).rows).toEqual([]);
});
