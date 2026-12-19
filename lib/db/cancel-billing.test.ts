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

const addTx = async (amount = 4500, extra = '') => (await db.query<{ id: string }>(
  `insert into public.transactions(ledger_id,created_by,type,amount,occurred_on,memo) values ($1,$2,'expense',$3,'2026-12-01',$4) returning id`, [ledger, sender, amount, extra])).rows[0].id;
async function addImport(text: string, type: string | null, amount = 4500, owner = sender) {
  await db.exec('reset role');
  const id = (await db.query<{ id: string }>(
    `insert into public.imports(ledger_id,owner_id,source,raw_text,dedupe_hash,amount,occurred_on,type) values ($1,$2,'sms',$3,$4,$5,'2026-12-02',$6) returning id`,
    [ledger, owner, text, randomUUID(), amount, type])).rows[0].id;
  await signIn(sender);
  return id;
}
const cancel = (item: string, tx: string | null, other: string | null = null) => db.query('select public.cancel_payment($1,$2,$3)', [item, tx, other]);
const status = async (id: string) => (await db.query<{ status: string }>('select status from public.imports where id=$1', [id])).rows[0]?.status;

it('moves the original payment to the trash and closes the cancellation', async () => {
  const tx = await addTx();
  const item = await addImport('승인취소 4,500원', null);
  await cancel(item, tx);
  expect((await db.query('select 1 from public.transactions where id=$1', [tx])).rows).toEqual([]);
  expect((await db.query('select 1 from public.transaction_trash where id=$1', [tx])).rows).toHaveLength(1);
  expect(await status(item)).toBe('ignored');
  await expect(cancel(item, tx)).rejects.toThrow('Not a cancellation');
});

it('ignores both notifications when the original is still pending', async () => {
  const original = await addImport('승인 4,500원', 'expense');
  const item = await addImport('승인취소 4,500원', null);
  await cancel(item, null, original);
  expect([await status(original), await status(item)]).toEqual(['ignored', 'ignored']);
});

it('rejects other amounts, ordinary notifications, missing targets and other people', async () => {
  const tx = await addTx(9900);
  const item = await addImport('승인취소 4,500원', null);
  await expect(cancel(item, tx)).rejects.toThrow('Transaction unavailable');
  await expect(cancel(item, null)).rejects.toThrow('Choose one target');
  await expect(cancel(await addImport('승인 9,900원', 'expense', 9900), tx)).rejects.toThrow('Not a cancellation');
  await expect(cancel(await addImport('승인취소 9,900원', null, 9900, partner), tx)).rejects.toThrow('Access denied');
  await signIn(outsider);
  await expect(cancel(item, tx)).rejects.toThrow('Access denied');
  await signIn(sender);
  expect((await db.query('select 1 from public.transactions where id=$1', [tx])).rows).toHaveLength(1);
});

it('stores billing days only as a pair and only for cards', async () => {
  const add = (kind: string, day: number | null, cutoff: number | null) =>
    db.query('insert into public.payment_methods(ledger_id,name,kind,billing_day,billing_cutoff_day) values ($1,$5,$2,$3,$4)', [ledger, kind, day, cutoff, randomUUID()]);
  await add('card', 14, 31);
  await add('cash', null, null);
  await expect(add('card', 14, null)).rejects.toThrow('billing_pair');
  await expect(add('cash', 14, 31)).rejects.toThrow('billing_card');
  await expect(add('card', 32, 31)).rejects.toThrow('billing_day');
});

it('keeps the summary log server only', async () => {
  await expect(db.exec('select * from public.monthly_summaries')).rejects.toThrow(/permission denied/);
});
