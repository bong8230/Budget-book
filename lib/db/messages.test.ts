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

const send = (body: string | null, target = ledger) =>
  db.query<{ id: string }>('select public.send_ledger_message($1, $2) as id', [target, body]);
const list = (target = ledger) =>
  db.query<{ id: string; sender_id: string; body: string }>('select id, sender_id, body from public.ledger_messages where ledger_id=$1', [target]);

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

it('allows members to read and send, and isolates outsiders', async () => {
  const { rows: [{ id }] } = await send('안녕');
  await signIn(partner);
  expect((await list()).rows).toEqual([{ id, sender_id: sender, body: '안녕' }]);
  await signIn(outsider);
  expect((await list()).rows).toEqual([]);
  await expect(send('안녕')).rejects.toThrow('Access denied');
});

it('denies direct writes and grants RPC execution only to authenticated users', async () => {
  await expect(db.query("insert into public.ledger_messages(ledger_id,sender_id,body) values ($1,$2,'x')", [ledger, sender])).rejects.toThrow(/permission denied/);
  await expect(db.exec("update public.ledger_messages set body='x'")).rejects.toThrow(/permission denied/);
  await expect(db.exec('delete from public.ledger_messages')).rejects.toThrow(/permission denied/);
  for (const role of ['anon', 'service_role']) {
    await db.exec(`reset role; set role ${role}`);
    await expect(send('x')).rejects.toThrow(/permission denied/);
  }
});

it('trims whitespace and validates lengths in characters', async () => {
  for (const invalid of [null, '', ' \t\n', '\u00a0\u3000', '가'.repeat(101)]) {
    await expect(send(invalid)).rejects.toThrow('INVALID_MESSAGE');
  }
  const body = '🙂'.repeat(98) + ' 끝';
  await send(`\t${body}\n `);
  expect((await list()).rows[0].body).toBe(body);
});

it('allows five messages per sender in a rolling minute and releases expired slots', async () => {
  for (let i = 0; i < 5; i++) await send(String(i));
  await expect(send('sixth')).rejects.toThrow('RATE_LIMIT');
  await signIn(partner);
  await send('reply');
  await db.exec('reset role');
  await db.query("update public.ledger_messages set created_at=now()-interval '61 seconds' where ledger_id=$1 and body='0'", [ledger]);
  await signIn(sender);
  await send('sixth');
  await expect(send('seventh')).rejects.toThrow('RATE_LIMIT');
});

it('prunes only messages older than 30 days in the target ledger', async () => {
  await db.exec('reset role');
  await db.query(`insert into public.ledger_messages(ledger_id,sender_id,body,created_at) values
    ($1,$3,'expired',now()-interval '31 days'), ($1,$3,'recent',now()-interval '29 days'),
    ($2,$4,'other',now()-interval '31 days')`, [ledger, otherLedger, sender, outsider]);
  await signIn(sender);
  await send('new');
  expect((await list()).rows.map(row => row.body).sort()).toEqual(['new', 'recent']);
  await signIn(outsider);
  expect((await list(otherLedger)).rows.map(row => row.body)).toEqual(['other']);
});

it('cascades account deletion and ledger deletion independently', async () => {
  await send('first');
  await signIn(partner);
  await send('reply');
  await db.exec('reset role');
  await db.query('delete from auth.users where id=$1', [sender]);
  expect((await list()).rows.map(row => row.sender_id)).toEqual([partner]);
  await db.query('delete from public.ledgers where id=$1', [ledger]);
  expect((await list()).rows).toEqual([]);
});
