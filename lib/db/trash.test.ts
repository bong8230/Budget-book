import { PGlite } from "@electric-sql/pglite";
import { readFile, readdir } from "node:fs/promises";
import { afterAll, beforeAll, beforeEach, afterEach, expect, it } from "vitest";
import { remainingDays } from "./trash";

const db = new PGlite();
const owner = "10000000-0000-0000-0000-000000000001";
const partner = "10000000-0000-0000-0000-000000000002";
const outsider = "10000000-0000-0000-0000-000000000003";
let ledger: string;
let id: string;

async function asUser(user: string) {
  await db.exec(`reset role; set role authenticated; select set_config('request.jwt.claim.sub','${user}',false)`);
}

beforeAll(async () => {
  await db.exec(`
    create role authenticated;
    create role anon;
    create role service_role bypassrls;
    create schema auth;
    create table auth.users(id uuid primary key, email text);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
    $$;
    grant usage on schema public,auth to authenticated,service_role;
    alter default privileges in schema public grant all on tables to authenticated,service_role;
    alter default privileges in schema public grant execute on functions to anon,authenticated,service_role;
    create publication supabase_realtime;
  `);
  const files = (await readdir("supabase/migrations")).sort();
  for (const file of files) {
    if (file > "20261219000000_transaction_trash.sql" || !file.endsWith(".sql")) continue;
    const sql = await readFile(`supabase/migrations/${file}`, "utf8");
    await db.exec(sql.replace("create extension if not exists pgcrypto with schema extensions;", ""));
  }
  await db.exec(await readFile("supabase/migrations/20261219000003_transaction_time.sql", "utf8"));
  await db.exec(`insert into auth.users values ('${owner}','a@example.com'), ('${partner}','b@example.com'), ('${outsider}','c@example.com')`);
  await asUser(owner);
  ledger = (await db.query<{ id: string }>("select public.create_ledger('가족') id")).rows[0].id;
  await db.exec("reset role");
  await db.query("insert into ledger_members(ledger_id,user_id,role) values ($1,$2,'member')", [ledger, partner]);
  id = (await db.query<{ id: string }>(
    "insert into transactions(ledger_id,created_by,type,amount,occurred_on,memo) values ($1,$2,'expense',7000,'2024-03-01','점심') returning id",
    [ledger, owner],
  )).rows[0].id;
}, 30000);

beforeEach(async () => {
  await db.exec("begin");
  await asUser(owner);
});
afterEach(async () => { await db.exec("rollback"); });
afterAll(() => db.close());

async function denied(sql: string, pattern: RegExp) {
  await db.exec("savepoint denied");
  await expect(db.query(sql)).rejects.toThrow(pattern);
  await db.exec("rollback to denied");
}

it("다른 가계부 접근과 직접 쓰기를 막고 두 멤버 모두 삭제·복구할 수 있다", async () => {
  await denied("delete from transactions", /permission denied/);
  await denied("delete from transaction_trash", /permission denied/);
  await denied("select purge_expired_transaction_trash()", /permission denied/);
  await asUser(outsider);
  await denied(`select trash_transaction('${id}')`, /unavailable/);
  await asUser(partner);
  await db.query("select trash_transaction($1)", [id]);
  expect((await db.query("select id from transactions")).rows).toHaveLength(0);
  expect((await db.query("select deleted_by from transaction_trash")).rows).toEqual([{ deleted_by: partner }]);
  await asUser(outsider);
  expect((await db.query("select id from transaction_trash")).rows).toHaveLength(0);
  await denied(`select restore_transaction('${id}')`, /unavailable/);
  await denied(`select purge_transaction('${id}')`, /unavailable/);
  await asUser(owner);
  await db.query("select restore_transaction($1)", [id]);
  await db.query("select trash_transaction($1)", [id]);
  await asUser(partner);
  await db.query("select purge_transaction($1)", [id]);
  await denied(`select restore_transaction('${id}')`, /unavailable/);
});

it("거래 원본과 가져오기 연결, 중복 후보를 함께 복구한다", async () => {
  await db.exec(`reset role;
    insert into imports(ledger_id,owner_id,source,dedupe_hash,status,transaction_id,duplicate_of,raw_text)
    values ('${ledger}','${owner}','sms','a','accepted','${id}',null,null),
           ('${ledger}','${owner}','sms','b','pending',null,'${id}','문자')`);
  const before = (await db.query("select * from transactions")).rows;
  await asUser(partner);
  await db.query("select trash_transaction($1)", [id]);
  await asUser(owner);
  expect((await db.query("select id from imports where transaction_id is null and duplicate_of is null")).rows).toHaveLength(2);
  await db.query("select restore_transaction($1)", [id]);
  expect((await db.query("select * from transactions")).rows).toEqual(before);
  expect((await db.query("select coalesce(transaction_id,duplicate_of) as id from imports")).rows).toEqual([{ id }, { id }]);
});

it("30일이 지나면 조회·복구를 차단하고 서비스 역할로 정리한다", async () => {
  const deletedAt = "2026-11-01T01:00:00+09:00";
  expect(remainingDays(deletedAt, Date.parse(deletedAt))).toBe(30);
  expect(remainingDays(deletedAt, Date.parse("2026-12-01T00:59:59+09:00"))).toBe(1);
  expect(remainingDays(deletedAt, Date.parse("2026-12-01T01:00:00+09:00"))).toBe(0);
  await db.query("select trash_transaction($1)", [id]);
  await db.exec("reset role; set role service_role");
  expect((await db.query("select purge_expired_transaction_trash()::int n")).rows[0]).toEqual({ n: 0 });
  await db.exec("reset role; update transaction_trash set deleted_at=now()-interval '30 days'");
  await asUser(owner);
  expect((await db.query("select id from transaction_trash")).rows).toHaveLength(0);
  await denied(`select restore_transaction('${id}')`, /unavailable/);
  await db.exec("reset role; set role service_role");
  expect((await db.query("select purge_expired_transaction_trash()::int n")).rows[0]).toEqual({ n: 1 });
});

it("분류·결제수단·작성자가 사라져도 복구하고 마지막 탈퇴 시 휴지통을 지운다", async () => {
  await db.exec(`reset role;
    insert into payment_methods(ledger_id,name,kind) values ('${ledger}','카드','card');
    update transactions set category_id=(select id from categories limit 1), payment_method_id=(select id from payment_methods);`);
  await asUser(owner);
  await db.query("select trash_transaction($1)", [id]);
  await db.exec(`reset role; delete from categories; delete from payment_methods; delete from auth.users where id='${owner}'`);
  await asUser(partner);
  expect((await db.query("select deleted_by from transaction_trash")).rows[0]).toEqual({ deleted_by: null });
  await db.query("select restore_transaction($1)", [id]);
  expect((await db.query("select created_by,category_id,payment_method_id from transactions")).rows[0])
    .toEqual({ created_by: null, category_id: null, payment_method_id: null });
  await db.query("select trash_transaction($1)", [id]);
  await db.exec(`reset role; delete from auth.users where id='${partner}'`);
  expect((await db.query("select * from transaction_trash")).rows).toHaveLength(0);
});

it("반복 등록은 삭제한 회차만 건너뛰고 영구 삭제 뒤에도 다시 만들지 않는다", async () => {
  await db.query("insert into recurring_items(ledger_id,name,type,amount,day_of_month,keyword,start_date) values ($1,'보험','expense',100,1,'보험','2024-01-01')", [ledger]);
  const generate = (date: string) => db.query<{ transaction_id: string }>("select * from generate_due_recurring($1,$2)", [ledger, date]);
  const first = (await generate("2024-01-01")).rows[0].transaction_id;
  await db.query("select trash_transaction($1)", [first]);
  expect((await generate("2024-02-01")).rows).toHaveLength(1);
  await db.query("select restore_transaction($1)", [first]);
  await db.query("select trash_transaction($1)", [first]);
  await db.query("select purge_transaction($1)", [first]);
  expect((await generate("2024-02-01")).rows).toHaveLength(0);
});

it("반복 날짜가 겹치면 복구를 보류하고 일정이 사라지면 연결만 해제한다", async () => {
  await db.query("insert into recurring_items(ledger_id,name,type,amount,day_of_month,keyword,start_date) values ($1,'구독','expense',300,1,'구독','2024-01-01')", [ledger]);
  const generated = await db.query<{ transaction_id: string }>("select * from generate_due_recurring($1,'2024-02-01')", [ledger]);
  const first = generated.rows[0].transaction_id;
  await db.query("select trash_transaction($1)", [first]);
  await db.exec("update transactions set occurred_on='2024-01-01' where recurring_item_id is not null");
  await denied(`select restore_transaction('${first}')`, /Recurring date already exists/);
  await db.exec("delete from recurring_items");
  await db.query("select restore_transaction($1)", [first]);
  expect((await db.query("select recurring_item_id from transactions where id=$1", [first])).rows[0])
    .toEqual({ recurring_item_id: null });
});

it("할부 회차 충돌 시 휴지통을 보존하고 할부 삭제 후 일반 거래로 복구한다", async () => {
  await db.query("select create_installment($1,$2,200,2,'2024-01-01',null,null,null,'할부')", [ledger, owner]);
  const first = (await db.query<{ id: string }>("select id from transactions where installment_no=1")).rows[0].id;
  await db.query("select trash_transaction($1)", [first]);
  await db.exec("update transactions set installment_no=1 where installment_no=2");
  await denied(`select restore_transaction('${first}')`, /Installment already exists/);
  await db.exec("reset role; delete from installment_plans");
  await asUser(partner);
  await db.query("select restore_transaction($1)", [first]);
  expect((await db.query("select installment_plan_id,installment_no from transactions where id=$1", [first])).rows[0])
    .toEqual({ installment_plan_id: null, installment_no: null });
});

it("휴지통에서 복구해도 시간이 남는다", async () => {
  await db.query("update transactions set occurred_time='20:15' where id=$1", [id]);
  await db.query("select trash_transaction($1)", [id]);
  await db.query("select restore_transaction($1)", [id]);
  expect((await db.query("select occurred_time::text t from transactions where id=$1", [id])).rows).toEqual([{ t: "20:15:00" }]);
});
