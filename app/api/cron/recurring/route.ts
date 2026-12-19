import { createClient } from '@supabase/supabase-js';
import { after, NextResponse } from 'next/server';
import { authorizedCron } from '@/lib/recurring/cron-auth';
import { recurringNotices } from '@/lib/recurring/notice';
import { notifyUsers } from '@/lib/push/notify';
import type { GeneratedRecurring } from '@/lib/db/queries';

export const runtime = 'nodejs';
export const maxDuration = 60;
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return NextResponse.json({ error: 'Cron is not configured' }, { status: 503 });
  if (!authorizedCron(request.headers.get('authorization'), secret)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
  after(async () => {
    try {
      const { error } = await db.rpc('purge_expired_transaction_trash');
      if (error) console.error('Transaction trash cleanup failed', error.code);
    } catch {
      console.error('Transaction trash cleanup request failed');
    }
  });
  const today = new Intl.DateTimeFormat('en-CA', { timeZone:'Asia/Seoul', year:'numeric', month:'2-digit', day:'2-digit' }).format(new Date());
  const { data, error } = await db.rpc('generate_due_recurring_all', { until_date: today });
  if (error) return NextResponse.json({ error: 'Unable to generate recurring transactions' }, { status: 500 });
  const created = (data ?? []) as GeneratedRecurring[];
  const queued = await db.from('recurring_notification_outbox').select('transaction_id,ledger_id,item_name,amount').order('created_at').order('transaction_id').limit(1000);
  if (queued.error) return NextResponse.json({ error: 'Transactions created but notification queue could not be loaded', created: created.length }, { status: 500 });
  const notices = recurringNotices(queued.data ?? []);
  const ledgers = notices.map(notice => notice.ledgerId);
  const members = ledgers.length ? await db.from('ledger_members').select('ledger_id,user_id').in('ledger_id', ledgers) : { data: [], error: null };
  if (members.error) return NextResponse.json({ error: 'Transactions created but notification recipients could not be loaded', created: created.length }, { status: 500 });
  let failed = 0;
  for (const { ledgerId, payload, transactionIds } of notices) {
    try {
      const recipients = (members.data ?? []).filter(member => member.ledger_id === ledgerId).map(member => member.user_id);
      const delivery = await notifyUsers(ledgerId, recipients, payload);
      if (delivery.failed) { failed += transactionIds.length; continue; }
    } catch { failed += transactionIds.length; continue; }
    for (let i = 0; i < transactionIds.length; i += 100) {
      const batch = transactionIds.slice(i, i + 100);
      try {
        const result = await db.from('recurring_notification_outbox').delete().in('transaction_id', batch);
        if (result.error) failed += batch.length;
      } catch { failed += batch.length; }
    }
  }
  return NextResponse.json({ created: created.length, notificationFailures: failed }, { status: failed ? 503 : 200, headers: { 'Cache-Control': 'no-store' } });
}
