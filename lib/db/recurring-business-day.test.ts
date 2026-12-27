import { PGlite } from "@electric-sql/pglite";
import { readFile, readdir } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";

const db = new PGlite();
const owner = "10000000-0000-0000-0000-000000000001";
let ledger: string;
const asUser = () => db.exec(`set role authenticated; select set_config('request.jwt.claim.sub','${owner}',false)`);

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
}, 30000);
beforeEach(async () => {
  await asUser();
  ledger = (await db.query<{ id: string }>("select public.create_ledger('가족') id")).rows[0].id;
});
afterAll(() => db.close());

const addItem = (start: string, over: { shift?: boolean; ahead?: number; frequency?: string } = {}) =>
  db.query("insert into recurring_items(ledger_id,name,keyword,type,amount,day_of_month,start_date,ahead_months,shift_holidays,frequency) values ($1,'보험','보험','expense',1000,extract(day from $2::date),$2,$3,$4,$5)", [ledger, start, over.ahead ?? 0, over.shift ?? true, over.frequency ?? "monthly"]);
const generate = async (until: string) =>
  (await db.query<{ day: string }>("select occurred_on::text as day from generate_due_recurring($1,$2) order by 1", [ledger, until])).rows.map((r) => r.day);
const days = async () => (await db.query<{ day: string }>("select occurred_on::text as day from transactions where ledger_id=$1 order by 1", [ledger])).rows.map((r) => r.day);
async function ingest(date: string, amount = 1000) {
  await db.exec("reset role; set role service_role");
  const args = [ledger, owner, "출금 알림", randomUUID(), amount, date];
  await db.query("select ingest_import($1,$2,'notification',$3,$4,$5,$6,'보험','expense',null,null,null,true,$6::date::timestamptz,'은행')", args);
  await asUser();
  return (await db.query<{ id: string; status: string; dup: string | null }>("select id,status,duplicate_of as dup from imports where ledger_id=$1 order by created_at desc, dedupe_hash limit 1", [ledger])).rows[0];
}

it("쉬는 날은 다음 평일로 옮기고, 대체공휴일도 건너뛰고, 두 번 만들지 않는다", async () => {
  await addItem("2026-10-03"); // 토요일이고 개천절. 5일 월요일은 대체공휴일
  expect(await generate("2026-10-03")).toEqual(["2026-10-06"]);
  expect(await generate("2026-10-06")).toEqual([]);
  expect(await generate("2026-11-03")).toEqual(["2026-11-03"]);
});
it("끄면 그날 그대로 만들고, 매주 반복은 다음 회차와 겹치지 않는다", async () => {
  await addItem("2026-10-03", { shift: false });
  expect(await generate("2026-10-03")).toEqual(["2026-10-03"]);
  await db.query("delete from recurring_items where ledger_id=$1", [ledger]);
  await addItem("2026-09-19", { frequency: "weekly" });
  expect(await generate("2026-10-03")).toEqual(["2026-09-21", "2026-09-28", "2026-10-06"]);
});
it("토요일에 등록된 반복은 월요일 알림과 합치고 날짜를 실제 출금일로 바꾼다", async () => {
  await addItem("2026-11-07", { shift: false });
  await generate("2026-11-07");
  const item = await ingest("2026-11-09");
  expect(item.status).toBe("pending");
  expect(item.dup).toBeTruthy();
  await db.query("select merge_import($1,$2)", [item.id, item.dup]);
  expect(await days()).toEqual(["2026-11-09"]);
  expect(await generate("2026-11-10")).toEqual([]);
  expect(await days()).toEqual(["2026-11-09"]);
});
it("다음 평일로 옮겨 둔 반복이 원래 날에 빠져도 알아본다", async () => {
  await addItem("2026-11-07");
  expect(await generate("2026-11-07")).toEqual(["2026-11-09"]);
  const item = await ingest("2026-11-07");
  expect(item.dup).toBeTruthy();
  await db.query("select merge_import($1,$2)", [item.id, item.dup]);
  expect(await days()).toEqual(["2026-11-07"]);
});
it("반복이 아닌 내역과 너무 늦은 알림은 전처럼 따로 본다", async () => {
  await db.query("insert into transactions(ledger_id,created_by,type,amount,occurred_on) values ($1,$2,'expense',1000,'2026-11-07')", [ledger, owner]);
  expect((await ingest("2026-11-09")).status).toBe("accepted");
  await addItem("2026-12-05", { shift: false });
  await generate("2026-12-05");
  expect((await ingest("2026-12-09")).status).toBe("accepted");
});
it("켜고 끄면 따로 고친 금액을 살린 채 앞으로 나갈 날짜만 옮긴다", async () => {
  // 트리거는 실제 오늘을 기준으로 하므로 다음 토요일부터 매달 반복을 시험한다
  const now = Date.parse(`${new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date())}T00:00:00Z`);
  const saturday = new Date(now + (((6 - new Date(now).getUTCDay() + 7) % 7) || 7) * 86_400_000).toISOString().slice(0, 10);
  const today = new Date(now).toISOString().slice(0, 10);
  await addItem(saturday, { shift: false, ahead: 3 });
  await generate(today);
  const before = await days();
  expect(before[0]).toBe(saturday);
  await db.query("update transactions set amount=1500 where ledger_id=$1 and occurred_on=$2", [ledger, saturday]);
  await db.query("update recurring_items set shift_holidays=true where ledger_id=$1", [ledger]);
  const after = await days();
  expect(after).toHaveLength(before.length);
  expect(after[0] > saturday).toBe(true);
  expect((await db.query("select amount::int from transactions where ledger_id=$1 and occurred_on=$2", [ledger, after[0]])).rows).toEqual([{ amount: 1500 }]);
  expect(await generate(today)).toEqual([]);
  // 끝나는 날의 회차가 밀렸어도 다른 값을 고칠 때 지워지지 않는다
  await db.query("update recurring_items set end_date=$2 where ledger_id=$1", [ledger, saturday]);
  await db.query("update recurring_items set name='새 보험' where ledger_id=$1", [ledger]);
  expect(await days()).toEqual([after[0]]);
  await db.query("update recurring_items set end_date=null where ledger_id=$1", [ledger]);
  expect(await generate(today)).toEqual(after.slice(1));
  await db.query("update recurring_items set shift_holidays=false where ledger_id=$1", [ledger]);
  expect(await days()).toEqual(before);
  expect((await db.query("select 1 from skipped_recurring_dates s join recurring_items r on r.id=s.recurring_item_id where r.ledger_id=$1", [ledger])).rows).toEqual([]);
  expect(await generate(today)).toEqual([]);
});
it("같은 금액의 반복이 둘이면 알림마다 다른 내역과 짝짓는다", async () => {
  await addItem("2026-11-07", { shift: false });
  await addItem("2026-11-07", { shift: false });
  await generate("2026-11-07");
  const first = await ingest("2026-11-09");
  const second = await ingest("2026-11-09");
  const pairs = (await db.query<{ dup: string }>("select duplicate_of as dup from imports where ledger_id=$1", [ledger])).rows;
  expect(first.dup && second.dup).toBeTruthy();
  expect(new Set(pairs.map((p) => p.dup)).size).toBe(2);
});
