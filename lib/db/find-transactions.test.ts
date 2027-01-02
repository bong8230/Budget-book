import { PGlite } from '@electric-sql/pglite';
import { readdir, readFile } from 'node:fs/promises';
import { afterAll, beforeAll, expect, it } from 'vitest';

const db = new PGlite();
const alice = '20000000-0000-0000-0000-000000000001';
const bob = '20000000-0000-0000-0000-000000000002';
let ledger: string, food: string;
const as = (id: string) => db.exec(`reset role; set role authenticated; select set_config('request.jwt.claim.sub','${id}',false);`);

beforeAll(async () => {
  await db.exec(`create role authenticated; create role anon; create role service_role bypassrls; create schema auth; create table auth.users(id uuid primary key,email text); create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$; grant usage on schema public,auth to authenticated,service_role; grant execute on function auth.uid() to authenticated,service_role; alter default privileges in schema public grant all on tables to authenticated,service_role; alter default privileges in schema public grant execute on functions to anon,authenticated,service_role; create publication supabase_realtime;`);
  for (const file of (await readdir('supabase/migrations')).filter((f) => f.endsWith('.sql')).sort())
    await db.exec((await readFile(`supabase/migrations/${file}`, 'utf8')).replace('create extension if not exists pgcrypto with schema extensions;', ''));
  await db.query('insert into auth.users(id,email) values ($1,$2),($3,$4)', [alice, 'a@example.com', bob, 'b@example.com']);
  await as(alice);
  ledger = (await db.query<{ id: string }>("select public.create_ledger('test') id")).rows[0].id;
  food = (await db.query<{ id: string }>("select id from public.categories where ledger_id=$1 and type='expense' limit 1", [ledger])).rows[0].id;
  const item = (await db.query<{ id: string }>("insert into public.recurring_items(ledger_id,name,keyword,type,amount,day_of_month,start_date,auto_create) values ($1,'월세','월세','expense',500,1,'2027-01-01',false) returning id", [ledger])).rows[0].id;
  await db.query(`insert into public.transactions(ledger_id,created_by,type,amount,occurred_on,title,category_id,recurring_item_id) values
    ($1,$2,'expense',500,'2027-01-01','월세',null,$4),($1,$2,'expense',50,'2027-01-02','커피',$3,null),($1,$2,'income',900,'2027-01-03','월급',null,null)`, [ledger, alice, food, item]);
}, 30_000);
afterAll(() => db.close());

const find = async (args: Record<string, unknown>) => {
  const names = Object.keys(args);
  return (await db.query<{ title: string }>(`select title from public.find_transactions(target_ledger => $1${names.map((n, i) => `, ${n} => $${i + 2}`).join('')})`, [ledger, ...Object.values(args)])).rows.map((r) => r.title);
};

it('조건을 모두 만족하는 내역만 최근 것부터 준다', async () => {
  expect(await find({})).toEqual(['월급', '커피', '월세']);
  expect(await find({ kind: 'expense' })).toEqual(['커피', '월세']);
  expect(await find({ from_date: '2027-01-02', to_date: '2027-01-02' })).toEqual(['커피']);
  expect(await find({ min_amount: 100, max_amount: 500 })).toEqual(['월세']);
  expect(await find({ category_key: food })).toEqual(['커피']);
  expect(await find({ category_key: 'none', kind: 'expense' })).toEqual(['월세']);
  expect(await find({ repeating: true })).toEqual(['월세']);
  expect(await find({ repeating: false, query: '커 피' })).toEqual(['커피']);
  expect(await find({ author: bob })).toEqual([]);
});
it('알림 기록은 받은 사람만 보고, 직접 지울 수 없다', async () => {
  await db.exec('reset role; set role service_role');
  await db.query("insert into public.notices(ledger_id,user_id,title,body,url) values ($1,$2,'제목','내용','/')", [ledger, alice]);
  await as(alice);
  expect((await db.query('select title from public.notices')).rows).toEqual([{ title: '제목' }]);
  await expect(db.query('delete from public.notices')).rejects.toThrow(/permission denied/);
  await as(bob);
  expect((await db.query('select title from public.notices')).rows).toEqual([]);
  expect(await find({})).toEqual([]);
  await db.exec('reset role; set role anon');
  await expect(find({})).rejects.toThrow(/permission denied/);
  await as(alice);
});
