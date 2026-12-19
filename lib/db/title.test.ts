import { PGlite } from "@electric-sql/pglite";
import { readFile, readdir } from "node:fs/promises";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from "vitest";

const db = new PGlite();
const owner = "10000000-0000-0000-0000-000000000001";
const SPLIT = "20261219000007_split_old_memos.sql";
let ledger: string;

const run = async (file: string) => db.exec((await readFile(`supabase/migrations/${file}`, "utf8")).replace("create extension if not exists pgcrypto with schema extensions;", ""));
const asOwner = () => db.exec(`reset role; set role authenticated; select set_config('request.jwt.claim.sub','${owner}',false)`);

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
  for (const file of (await readdir("supabase/migrations")).sort()) if (file.endsWith(".sql") && file < SPLIT) await run(file);
  await db.exec(`insert into auth.users values ('${owner}','a@example.com')`);
  await asOwner();
  ledger = (await db.query<{ id: string }>("select public.create_ledger('가족') id")).rows[0].id;
}, 30000);
beforeEach(async () => { await db.exec("begin"); await asOwner(); });
afterEach(async () => { await db.exec("rollback"); });
afterAll(() => db.close());

type Row = { title: string | null; memo: string };
async function add(values: Partial<{ title: string | null; memo: string; merchant: string; source: string; day: string }>): Promise<Row & { id: string }> {
  const { title = null, memo = "", merchant = null, source = "manual", day = "2026-12-01" } = values;
  return (await db.query<Row & { id: string }>(
    "insert into transactions(ledger_id,created_by,type,amount,occurred_on,title,memo,merchant,source) values ($1,$2,'expense',1000,$3,$4,$5,$6,$7) returning id,title,memo",
    [ledger, owner, day, title, memo, merchant, source],
  )).rows[0];
}

it("직접 정한 값은 그대로 두고, 정하지 않았으면 나눈다", async () => {
  expect(await add({ title: "가스비", memo: "코원" })).toMatchObject({ title: "가스비", memo: "코원" });
  expect(await add({ title: "", memo: "메모만" })).toMatchObject({ title: "", memo: "메모만" });
  expect(await add({ memo: "꽃" })).toMatchObject({ title: "꽃", memo: "" });
  expect(await add({ memo: "쿠팡 · 생활비 · 신용카드" })).toMatchObject({ title: "쿠팡", memo: "생활비 · 신용카드" });
});

it("가져온 내역은 상호명을 메모에 남기고, 최근 3번 같은 이름이면 그 이름을 쓴다", async () => {
  const shop = { merchant: "코원", memo: "코원", source: "import" };
  expect(await add(shop)).toMatchObject({ title: "코원", memo: "코원" });
  await db.exec("update transactions set title='가스비'");
  expect(await add({ ...shop, day: "2026-12-02" })).toMatchObject({ title: "가스비", memo: "코원" });
  expect(await add({ ...shop, memo: "관리비", day: "2026-12-03" })).toMatchObject({ title: "관리비", memo: "코원" });
  expect(await add({ ...shop, day: "2026-12-04" })).toMatchObject({ title: "코원", memo: "코원" });
});

it("칸보다 긴 메모도 글자를 잃지 않는다", async () => {
  const long = "가".repeat(250);
  expect(await add({ memo: long })).toMatchObject({ title: "가".repeat(200), memo: long });
  expect(await add({ memo: `${long} · 생활비` })).toMatchObject({ title: "가".repeat(200), memo: `${long} · 생활비` });
  const { id } = await add({ memo: "짧은 이름" });
  await db.exec("reset role; alter table transactions disable trigger fill_transaction_title");
  const old = await add({ memo: long });
  await run(SPLIT);
  expect((await db.query("select title,memo from transactions where id=$1", [old.id])).rows).toEqual([{ title: "가".repeat(200), memo: long }]);
  expect((await db.query("select title from transactions where id=$1", [id])).rows).toEqual([{ title: "짧은 이름" }]);
});

it("할부와 반복도 두 칸으로 나뉘고, 휴지통에서 복구해도 그대로다", async () => {
  await db.query("select create_installment($1,$2,3000,3,'2026-12-01',null,null,null,'냉장고 · 하이마트')", [ledger, owner]);
  expect((await db.query("select title,memo from transactions order by installment_no")).rows[0]).toEqual({ title: "냉장고", memo: "하이마트 (1/3)" });
  await db.query("insert into recurring_items(ledger_id,name,keyword,type,amount,day_of_month,start_date,memo) values ($1,'가스비','가스비','expense',5000,1,'2026-01-01','코원')", [ledger]);
  await db.query("select * from generate_due_recurring($1,'2026-01-31')", [ledger]);
  expect((await db.query("select title,memo from transactions where recurring_item_id is not null")).rows).toEqual([{ title: "가스비", memo: "코원" }]);

  const { id } = await add({ title: "", memo: "메모만" });
  await db.query("select trash_transaction($1)", [id]);
  await db.query("select restore_transaction($1)", [id]);
  expect((await db.query("select title,memo from transactions where id=$1", [id])).rows).toEqual([{ title: "", memo: "메모만" }]);
});

it("예전 내역을 나누고 원래 메모를 남긴다", async () => {
  await db.exec("reset role; alter table transactions disable trigger fill_transaction_title");
  const ids = [await add({ memo: "쿠팡 · 생활비 · 신용카드", merchant: "쿠팡" }), await add({ memo: "피시방", merchant: "피씨온", source: "import" }), await add({ memo: "꽃" }), await add({ title: "가스비", memo: "코원" })].map((r) => r.id);
  await run(SPLIT);
  const rows = (await db.query<Row & { id: string }>("select id,title,memo from transactions")).rows;
  expect(ids.map((id) => { const r = rows.find((x) => x.id === id)!; return [r.title, r.memo]; })).toEqual([["쿠팡", "생활비 · 신용카드"], ["피시방", "피씨온"], ["꽃", ""], ["가스비", "코원"]]);
  expect((await db.query("select memo from transaction_memo_backup order by memo")).rows).toEqual([{ memo: "꽃" }, { memo: "쿠팡 · 생활비 · 신용카드" }, { memo: "피시방" }].sort((a, b) => a.memo.localeCompare(b.memo, "en")));
});
