import { PGlite } from '@electric-sql/pglite';
import { readFile, readdir } from 'node:fs/promises';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';

const db = new PGlite();
const [me, partner, ledger] = [randomUUID(), randomUUID(), randomUUID()];
const signIn = async (id: string) => { await db.exec('reset role; set role authenticated'); await db.query("select set_config('request.jwt.claim.sub', $1, false)", [id]); };

beforeAll(async () => {
  await db.exec(`
    create role authenticated; create role anon; create role service_role bypassrls;
    create schema auth; create table auth.users(id uuid primary key, email text);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema public, auth to authenticated, service_role;
    alter default privileges in schema public grant all on tables to authenticated, service_role;
    alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
    create publication supabase_realtime;
  `);
  for (const file of (await readdir('supabase/migrations')).filter(name => name.endsWith('.sql')).sort()) {
    await db.exec((await readFile(`supabase/migrations/${file}`, 'utf8')).replace('create extension if not exists pgcrypto with schema extensions;', ''));
  }
  await db.query('insert into auth.users(id) values ($1), ($2)', [me, partner]);
  await db.query("insert into public.ledgers(id,name,created_by) values ($1,'home',$2)", [ledger, me]);
  await db.query("insert into public.ledger_members(ledger_id,user_id,role) values ($1,$2,'owner'),($1,$3,'member')", [ledger, me, partner]);
}, 30_000);
afterAll(() => db.close());

it('keeps each member’s blocked notifications to themselves', async () => {
  await signIn(me);
  await db.query("insert into public.import_blocks(ledger_id,kind,app_name,value,label) values ($1,'sender','카톡','동네 모임방','동네 모임방')", [ledger]);
  await expect(db.query("insert into public.import_blocks(ledger_id,kind,app_name,value,label) values ($1,'sender','카톡','동네 모임방','동네 모임방')", [ledger])).rejects.toThrow();
  await db.query("insert into public.import_blocks(ledger_id,kind,value,label) values ($1,'shape','출금 #원','출금 5원')", [ledger]);
  await expect(db.query("insert into public.import_blocks(ledger_id,kind,value,label) values ($1,'shape','출금 #원','출금 5원')", [ledger])).rejects.toThrow();
  await expect(db.query("insert into public.import_blocks(ledger_id,owner_id,kind,value,label) values ($1,$2,'shape','x','x')", [ledger, partner])).rejects.toThrow();
  await signIn(partner);
  expect((await db.query('select 1 from public.import_blocks')).rows).toHaveLength(0);
  await db.query('delete from public.import_blocks');
  await signIn(me);
  expect((await db.query('select 1 from public.import_blocks')).rows).toHaveLength(2);
  await expect(db.query("update public.import_blocks set value='y'")).rejects.toThrow();
  await db.query("delete from public.import_blocks where kind='shape'");
  expect((await db.query('select kind from public.import_blocks')).rows).toEqual([{ kind: 'sender' }]);
});
