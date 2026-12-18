import { PGlite } from '@electric-sql/pglite';
import { readdir, readFile } from 'node:fs/promises';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { periodOf } from '@/lib/period';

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

describe('month start day SQL', () => {
  it('defaults to 1 and lets only members change it within 1-28', async () => {
    const read = async () => (await db.query<{ d: number }>('select month_start_day d from public.ledgers where id=$1', [ledger])).rows[0]?.d;
    expect(await read()).toBe(1);
    await db.query('select public.set_month_start_day($1,25)', [ledger]);
    expect(await read()).toBe(25);
    for (const bad of [0, 29, null]) await expect(db.query('select public.set_month_start_day($1,$2)', [ledger, bad])).rejects.toThrow('Invalid start day');
    await as(bob);
    await expect(db.query('select public.set_month_start_day($1,3)', [ledger])).rejects.toThrow('Access denied');
    await as(alice);
    expect(await read()).toBe(25);
  });

  it('agrees with lib/period.ts for every start day', async () => {
    await db.exec('reset role');
    const { rows } = await db.query<{ day: string; s: number; month: string }>(
      "select d::date::text as day, s, to_char(public.ledger_month(d::date,s),'YYYY-MM') as month from generate_series('2027-12-01'::date,'2028-03-31'::date,'1 day') d, generate_series(1,28) s",
    );
    expect(rows).toHaveLength(122 * 28);
    expect(rows.filter((r) => periodOf(r.day, r.s) !== r.month)).toEqual([]);
  });

  it('limits AI spending by the ledger month, not the calendar month', async () => {
    await db.exec('reset role');
    const { today } = (await db.query<{ today: string }>("select (now() at time zone 'Asia/Seoul')::date::text today")).rows[0];
    // 오늘이 달의 첫날이 되게 해서 어제 지출은 지난달이 되게 한다 (29일 이후면 28일)
    const start = Math.min(Number(today.slice(8)), 28);
    await db.query('update public.ledgers set month_start_day=$2 where id=$1', [ledger, start]);
    const month = `${periodOf(today, start)}-01`;
    await db.query('insert into public.monthly_budgets(ledger_id,month,amount) values($1,$2,100000)', [ledger, month]);
    const first = `${today.slice(0, 8)}${String(start).padStart(2, '0')}`;
    await db.query("insert into public.transactions(ledger_id,type,amount,occurred_on,created_by) values($1,'expense',99000,$2::date-1,$3)", [ledger, first, alice]);
    const reserve = async () => (await db.query<{ id: string | null }>('select public.reserve_ai_budget($1,$2,1000,100000) id', [ledger, alice])).rows[0].id;
    expect(await reserve()).not.toBeNull();
    await db.query("insert into public.transactions(ledger_id,type,amount,occurred_on,created_by) values($1,'expense',99000,$2::date,$3)", [ledger, first, alice]);
    expect(await reserve()).toBeNull();
  });

  it('lets a sole member with devices and subscriptions delete the account', async () => {
    await db.exec('reset role');
    await db.query("insert into public.push_subscriptions(ledger_id,owner_id,endpoint,p256dh,auth) values($1,$2,'https://push.example/x','p','a')", [ledger, alice]);
    await db.query("insert into public.imports(ledger_id,owner_id,source,raw_text,dedupe_hash) values($1,$2,'sms','t','h')", [ledger, alice]);
    await db.query('delete from auth.users where id=$1', [alice]);
    expect((await db.query('select id from public.ledgers where id=$1', [ledger])).rows).toHaveLength(0);
  });
});
