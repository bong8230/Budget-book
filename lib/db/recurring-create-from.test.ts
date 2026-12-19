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
    "insert into recurring_items(ledger_id,name,keyword,type,amount,day_of_month,start_date,max_count,create_from) values ($1,'할부','할부','expense',1000,20,'2024-12-20',24,'2024-12-20')",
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
  await db.query("insert into recurring_items(ledger_id,name,keyword,type,amount,day_of_month,start_date,frequency) values ($1,'커피','커피','expense',1000,1,'2024-01-01','weekly')", [ledger]);
  expect(await days("2024-01-15")).toEqual(["2024-01-01", "2024-01-08", "2024-01-15"]);
});
