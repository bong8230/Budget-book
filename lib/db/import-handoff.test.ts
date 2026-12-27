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
const share = async (id: string, on: boolean) => (await db.query<{ owner: string }>('select public.share_import($1,$2) as owner', [id, on])).rows[0].owner;
const resolve = async (id: string, action: string) => (await db.query<{ id: string | null }>('select public.resolve_import($1,$2) as id', [id, action])).rows[0].id;
const visible = async (id: string) => (await db.query('select 1 from public.imports where id=$1', [id])).rows.length === 1;

it('shows only the handed-over notification to the other member', async () => {
  const asked = await addImport('승인 4,500원', 'expense');
  const kept = await addImport('승인 9,900원', 'expense', 9900);
  await share(asked, true);
  await signIn(partner);
  expect([await visible(asked), await visible(kept)]).toEqual([true, false]);
  await expect(resolve(kept, 'accept')).rejects.toThrow('Access denied');
  await expect(share(kept, true)).rejects.toThrow('Access denied');
  await signIn(outsider);
  expect(await visible(asked)).toBe(false);
  await expect(resolve(asked, 'accept')).rejects.toThrow('Access denied');
  await expect(share(asked, false)).rejects.toThrow('Access denied');
});

it('lets the other member register it once under their own name', async () => {
  const item = await addImport('승인 4,500원', 'expense');
  await share(item, true);
  await signIn(partner);
  const tx = await resolve(item, 'accept');
  expect((await db.query('select created_by from public.transactions where id=$1', [tx])).rows).toEqual([{ created_by: partner }]);
  await signIn(sender);
  await expect(resolve(item, 'accept')).rejects.toThrow('Already processed');
  await expect(share(item, false)).rejects.toThrow('Already processed');
});

it('lets the other member return it but not ignore it', async () => {
  const item = await addImport('승인 4,500원', 'expense');
  await share(item, true);
  await signIn(partner);
  await expect(resolve(item, 'ignore')).rejects.toThrow('Access denied');
  expect(await share(item, false)).toBe(sender);
  expect(await visible(item)).toBe(false);
  await signIn(sender);
  expect(await resolve(item, 'ignore')).toBeNull();
});

it('merges a handed-over notification into an entry already typed in', async () => {
  const tx = await addTx();
  const item = await addImport('승인 4,500원', 'expense');
  await db.exec('reset role');
  await db.query('update public.imports set duplicate_of=$2 where id=$1', [item, tx]);
  await signIn(partner);
  await expect(db.query('select public.merge_import($1,$2)', [item, tx])).rejects.toThrow('Access denied');
  await signIn(sender);
  await share(item, true);
  await signIn(partner);
  await db.query('select public.merge_import($1,$2)', [item, tx]);
  expect((await db.query('select status,transaction_id from public.imports where id=$1', [item])).rows).toEqual([{ status: 'accepted', transaction_id: tx }]);
});

it('refuses cancellations and ledgers with no one else', async () => {
  const item = await addImport('승인취소 4,500원', null);
  await expect(share(item, true)).rejects.toThrow('Cancellation cannot be shared');
  const other = await addImport('승인 4,500원', 'expense');
  await db.exec('reset role');
  await db.query('delete from public.ledger_members where ledger_id=$1 and user_id=$2', [ledger, partner]);
  await signIn(sender);
  await expect(share(other, true)).rejects.toThrow('No one to share with');
});

async function addCard(owner = sender) {
  return (await db.query<{ id: string }>("insert into public.payment_methods(ledger_id,name,kind,owner_id) values ($1,'행복 체크카드','card',$2) returning id", [ledger, owner])).rows[0].id;
}
async function cardImport(card: string, type: string | null = 'expense', text = '승인 4,500원', owner = sender) {
  await db.exec('reset role');
  const id = (await db.query<{ id: string }>(
    `insert into public.imports(ledger_id,owner_id,source,raw_text,dedupe_hash,amount,occurred_on,type,payment_method_id) values ($1,$2,'sms',$3,$4,4500,'2026-12-02',$5,$6) returning id`,
    [ledger, owner, text, randomUUID(), type, card])).rows[0].id;
  await signIn(owner);
  return id;
}
const sharing = (card: string, on: boolean) => db.query('select public.set_import_sharing($1,$2)', [card, on]);

it('shares new payments of a chosen card only, without deposits or cancellations', async () => {
  const [card, other] = [await addCard(), await addCard()];
  await sharing(card, true);
  const ids = [await cardImport(card), await cardImport(card, null), await cardImport(other), await cardImport(card, 'income'), await cardImport(card, null, '승인취소 4,500원')];
  await signIn(partner);
  expect(await Promise.all(ids.map(visible))).toEqual([true, true, false, false, false]);
  expect(await resolve(ids[0], 'accept')).not.toBeNull();
});

it('keeps the choice personal: the other phone is not affected', async () => {
  const card = await addCard();
  await sharing(card, true);
  const theirs = await cardImport(card, 'expense', '승인 4,500원', partner);
  await signIn(sender);
  expect(await visible(theirs)).toBe(false);
  await signIn(partner);
  expect((await db.query('select * from public.import_shares')).rows).toEqual([]);
  await signIn(outsider);
  await expect(sharing(card, true)).rejects.toThrow('Access denied');
});

it('applies to waiting items when switched, but leaves returned and asked ones alone', async () => {
  const card = await addCard();
  const [returned, waiting] = [await cardImport(card), await cardImport(card)];
  await sharing(card, true);
  await signIn(partner);
  expect(await visible(waiting)).toBe(true);
  await share(returned, false);
  await signIn(sender);
  await sharing(card, true);
  const asked = await addImport('승인 4,500원', 'expense');
  await share(asked, true);
  await signIn(partner);
  expect(await visible(returned)).toBe(false);
  await signIn(sender);
  await sharing(card, false);
  await signIn(partner);
  expect([await visible(waiting), await visible(asked)]).toEqual([false, true]);
});

it('lets only the receiver bring back an ignored notification', async () => {
  const restore = (id: string) => db.query('select public.restore_import($1)', [id]);
  const id = await addImport('승인 4,500원', 'expense');
  await expect(restore(id)).rejects.toThrow('Not restorable');
  await share(id, true);
  await resolve(id, 'ignore');
  for (const other of [partner, outsider]) {
    await signIn(other);
    await expect(restore(id)).rejects.toThrow('Access denied');
  }
  await signIn(sender);
  await restore(id);
  expect((await db.query('select status,processed_at,shared_at from public.imports where id=$1', [id])).rows).toEqual([{ status: 'pending', processed_at: null, shared_at: null }]);
  expect(await resolve(id, 'accept')).toBeTruthy();
  await expect(restore(id)).rejects.toThrow('Not restorable');

  const old = await addImport('승인 5,000원', 'expense', 5000);
  await resolve(old, 'ignore');
  await db.exec('reset role');
  await db.query('update public.imports set raw_text=null where id=$1', [old]);
  await signIn(sender);
  await expect(restore(old)).rejects.toThrow('Not restorable');
});

it('brings back a shared card notification to the partner only while the card is still shared', async () => {
  const card = (await db.query<{ id: string }>("insert into public.payment_methods(ledger_id,name,kind) values ($1,'카드','card') returning id", [ledger])).rows[0].id;
  const id = await addImport('승인 4,500원', 'expense');
  await db.exec('reset role');
  await db.query('update public.imports set payment_method_id=$2 where id=$1', [id, card]);
  await signIn(sender);
  const seen = async () => { await signIn(partner); const v = await visible(id); await signIn(sender); return v; };
  await db.query('select public.set_import_sharing($1,true)', [card]);
  await resolve(id, 'ignore');
  await db.query('select public.restore_import($1)', [id]);
  expect(await seen()).toBe(true);
  await resolve(id, 'ignore');
  await db.query('select public.set_import_sharing($1,false)', [card]);
  await db.query('select public.restore_import($1)', [id]);
  expect(await seen()).toBe(false);
});
