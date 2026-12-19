import { PGlite } from '@electric-sql/pglite';
import { readdir, readFile } from 'node:fs/promises';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';


const db = new PGlite();
const alice = '20000000-0000-0000-0000-000000000001';
const bob = '20000000-0000-0000-0000-000000000002';
let ledger: string;
const as = (id: string) => db.exec(`reset role; set role authenticated; select set_config('request.jwt.claim.sub','${id}',false);`);

beforeAll(async () => {
  await db.exec(`create role authenticated; create role anon; create role service_role bypassrls; create schema auth; create table auth.users(id uuid primary key,email text); create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$; grant usage on schema public,auth to authenticated,service_role; grant execute on function auth.uid() to authenticated,service_role; alter default privileges in schema public grant all on tables to authenticated,service_role; alter default privileges in schema public grant execute on functions to anon,authenticated,service_role; create publication supabase_realtime;`);
  for (const file of (await readdir('supabase/migrations')).filter((f) => f.endsWith('.sql')).sort())
    await db.exec((await readFile(`supabase/migrations/${file}`, 'utf8')).replace('create extension if not exists pgcrypto with schema extensions;', ''));
  await db.query('insert into auth.users(id,email) values ($1,$2),($3,$4)', [alice, 'a@example.com', bob, 'b@example.com']);
  await as(alice);
  ledger = (await db.query<{ id: string }>("select public.create_ledger('test') id")).rows[0].id;
}, 30_000);
afterAll(() => db.close());

const search = async (q: string, limit = 300) => (await db.query<{ title: string }>(
  'select title from public.search_transactions($1,$2,$3)', [ledger, q, limit],
)).rows.map(row => row.title);

describe('transaction search', () => {
  beforeAll(async () => {
    await db.query(`insert into public.transactions(ledger_id,created_by,type,amount,occurred_on,title,memo,merchant)
      values ($1,$2,'expense',1,'2026-12-19','Gas Fee','A%_B','코원 에너지'),
             ($1,$2,'expense',1,'2025-01-01','gas','AxyB',null)`, [ledger, alice]);
  });

  it('matches title, memo and merchant literally across case and whitespace', async () => {
    for (const q of ['gAS\tfee', '%_', '코 원에너지']) expect(await search(q)).toEqual(['Gas Fee']);
    expect(await search(' gas ')).toEqual(['Gas Fee', 'gas']);
    expect(await search('gas', 1)).toEqual(['Gas Fee']);
    expect(await search(' \t\n')).toEqual([]);
    expect(await search('gas', -1)).toEqual([]);
  });

  it('returns at most the newest 300 rows', async () => {
    await db.query(`insert into public.transactions(ledger_id,created_by,type,amount,occurred_on,title)
      select $1,$2,'expense',1,date '2020-01-01'+i,'test-'||i from generate_series(1,301) i`, [ledger, alice]);
    const rows = await search('test-', 500);
    expect(rows).toHaveLength(300);
    expect([rows[0], rows.at(-1)]).toEqual(['test-301', 'test-2']);
  });

  it('honors ledger membership and denies anonymous calls', async () => {
    await as(bob);
    expect(await search('gas')).toEqual([]);
    await db.exec('reset role; set role anon');
    await expect(search('gas')).rejects.toThrow(/permission denied/);
    await as(alice);
  });
});
