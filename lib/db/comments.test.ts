import { PGlite } from '@electric-sql/pglite';
import { readFile, readdir } from 'node:fs/promises';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';

const db = new PGlite();
let sender: string, partner: string, outsider: string, ledger: string, otherLedger: string;

async function signIn(id: string) {
  await db.exec('reset role; set role authenticated');
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [id]);
}


beforeAll(async () => {
  await db.exec(`
    create role authenticated; create role anon; create role service_role bypassrls;
    create schema auth; create table auth.users(id uuid primary key, email text);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    grant usage on schema public, auth to authenticated, service_role;
    alter default privileges in schema public grant all on tables to authenticated, service_role;
    alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
    create publication supabase_realtime;
  `);
  for (const file of (await readdir('supabase/migrations')).filter(name => name.endsWith('.sql')).sort()) {
    const sql = await readFile(`supabase/migrations/${file}`, 'utf8');
    await db.exec(sql.replace('create extension if not exists pgcrypto with schema extensions;', ''));
  }
}, 30_000);

beforeEach(async () => {
  [sender, partner, outsider, ledger, otherLedger] = Array.from({ length: 5 }, () => randomUUID());
  await db.exec('reset role');
  await db.query('insert into auth.users(id) values ($1), ($2), ($3)', [sender, partner, outsider]);
  await db.query("insert into public.ledgers(id,name,created_by) values ($1,'home',$3), ($2,'other',$4)", [ledger, otherLedger, sender, outsider]);
  await db.query("insert into public.ledger_members(ledger_id,user_id,role) values ($1,$3,'owner'),($1,$4,'member'),($2,$5,'owner')",
    [ledger, otherLedger, sender, partner, outsider]);
  await signIn(sender);
});
afterAll(() => db.close());

const addTx = async () => (await db.query<{ id: string }>(
  `insert into public.transactions(ledger_id,created_by,type,amount,occurred_on,memo) values ($1,$2,'expense',4500,'2026-12-01','') returning id`, [ledger, sender])).rows[0].id;
const comment = (tx: string, body: string | null) => db.query('select public.add_transaction_comment($1,$2)', [tx, body]);
const bodies = async () => (await db.query<{ body: string }>('select body from public.transaction_comments where ledger_id=$1 order by created_at', [ledger])).rows.map(r => r.body);

it('lets both members comment and hides the thread from outsiders', async () => {
  const tx = await addTx();
  await comment(tx, '  이거   뭐예요? ');
  await signIn(partner);
  await comment(tx, '기저귀');
  expect(await bodies()).toEqual(['이거 뭐예요?', '기저귀']);
  await signIn(outsider);
  expect(await bodies()).toEqual([]);
  await expect(comment(tx, 'x')).rejects.toThrow('Access denied');
});

it('rejects empty, long and too frequent comments, and direct writes', async () => {
  const tx = await addTx();
  for (const body of [null, '  ', 'x'.repeat(201)]) await expect(comment(tx, body)).rejects.toThrow('INVALID_COMMENT');
  for (let i = 0; i < 10; i++) await comment(tx, `c${i}`);
  await expect(comment(tx, 'x')).rejects.toThrow('RATE_LIMIT');
  await expect(db.query("insert into public.transaction_comments(ledger_id,transaction_id,sender_id,body) values ($1,$2,$3,'x')", [ledger, tx, sender])).rejects.toThrow(/permission denied/);
});

it('keeps comments through trash and restore, and prunes them once the entry is gone', async () => {
  const [tx, other] = [await addTx(), await addTx()];
  await comment(tx, 'first');
  await db.query('select public.trash_transaction($1)', [tx]);
  await comment(other, 'second');
  expect(await bodies()).toEqual(['first', 'second']);
  await db.query('select public.restore_transaction($1)', [tx]);
  expect(await bodies()).toContain('first');
  await db.exec('reset role');
  await db.query('delete from public.transactions where id=$1', [tx]);
  await signIn(sender);
  await comment(other, 'third');
  expect(await bodies()).toEqual(['second', 'third']);
});

it('does not block account or ledger deletion', async () => {
  const tx = await addTx();
  await signIn(partner);
  await comment(tx, 'x');
  await db.exec('reset role');
  await db.query('delete from public.ledger_members where user_id=$1', [partner]);
  await db.query('delete from auth.users where id=$1', [partner]);
  expect(await bodies()).toEqual([]);
  await db.query('delete from public.ledgers where id=$1', [ledger]);
});
