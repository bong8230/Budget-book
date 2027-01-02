import 'server-only';
import { createClient as createAdmin, type SupabaseClient } from '@supabase/supabase-js';
// web-push 4 는 default export 가 없는 ESM 이다. `import webpush from` 은 운영에서 undefined 가 된다
import * as webpush from 'web-push';
import { createClient } from '@/lib/db/server';

export type PushPayload = { title: string; body: string; url: string; id?: string; /** 같은 tag 의 알림이 다시 오면 쌓지 않고 바꿔 보여 준다 */ tag?: string };
/** expired: 만료돼서 지운 기기 수. 받지 못한 것이지만 서버 오류는 아니라 failed와 따로 센다 */
export type PushResult = { attempted: number; failed: number; expired: number };

/** 앱의 종 화면에서 다시 볼 수 있게 30일 동안 남긴다. 남기지 못해도 알림은 보낸다 */
async function keepNotice(admin: SupabaseClient, ledgerId: string, userIds: string[], payload: PushPayload): Promise<void> {
  try {
    const { error } = await admin.from('notices').insert(userIds.map(user_id => ({ ledger_id: ledgerId, user_id, title: payload.title, body: payload.body, url: payload.url })));
    if (error) console.error('push: cannot keep notice', error.message);
    await admin.from('notices').delete().eq('ledger_id', ledgerId).lt('created_at', new Date(Date.now() - 30 * 86_400_000).toISOString());
  } catch (error) { console.error('push: cannot keep notice', (error as Error).message); }
}

/** Server-internal delivery. Failures are isolated from the transaction/import itself. */
export async function notifyUsers(ledgerId: string, userIds: string[], payload: PushPayload, onlyEndpoint?: string): Promise<PushResult> {
  if (!userIds.length) return { attempted: 0, failed: 0, expired: 0 };
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY || !process.env.NEXT_PUBLIC_SUPABASE_URL) return { attempted: 0, failed: 1, expired: 0 };
  const admin = createAdmin(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
  // 한 기기로만 보내는 것은 시험 알림이라 남기지 않는다
  if (!onlyEndpoint) await keepNotice(admin, ledgerId, userIds, payload);
  if (!process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || !process.env.VAPID_PRIVATE_KEY) return { attempted: 0, failed: 1, expired: 0 };
  const { data: rows, error } = await admin.from('push_subscriptions').select('id,endpoint,p256dh,auth').eq('ledger_id', ledgerId).in('owner_id', userIds);
  if (error || !rows) { console.error('push: cannot load subscriptions', error?.message); return { attempted: 0, failed: 1, expired: 0 }; }
  const data = onlyEndpoint ? rows.filter(row => row.endpoint === onlyEndpoint) : rows;
  try { webpush.setVapidDetails('mailto:admin@example.com', process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY); } catch (error) { console.error('push: invalid VAPID settings', (error as Error).message); return { attempted: 0, failed: 1, expired: 0 }; }
  const results = await Promise.all(data.map(async subscription => {
    try {
      await webpush.sendNotification({ endpoint: subscription.endpoint, keys: { p256dh: subscription.p256dh, auth: subscription.auth } }, JSON.stringify(payload), { urgency: 'high' }); // 절전 중인 휴대폰에도 바로 전달
    } catch (error) {
      const status = (error as { statusCode?: number }).statusCode;
      console.error('push failed', new URL(subscription.endpoint).hostname, status ?? (error as Error).message);
      if (status === 404 || status === 410) { await admin.from('push_subscriptions').delete().eq('id', subscription.id); return 'expired'; }
      return 'failed';
    }
    return 'sent';
  }));
  return { attempted: data.length, failed: results.filter(result => result === 'failed').length, expired: results.filter(result => result === 'expired').length };
}

/** Called by an authenticated server action after inserting a transaction. */
export async function notifyLedger(ledgerId: string, exceptUserId: string, payload: PushPayload): Promise<void> {
  const db = await createClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user || user.id !== exceptUserId) return;
  const { data: members } = await db.from('ledger_members').select('user_id').eq('ledger_id', ledgerId);
  if (!members?.some(member => member.user_id === user.id)) return;
  await notifyUsers(ledgerId, members.filter(member => member.user_id !== user.id).map(member => member.user_id), payload);
}

/** Notify the owner only after verifying the pending request belongs to the signed-in requester. */
export async function notifyJoinRequest(requestId: string): Promise<void> {
  const db = await createClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) return;
  const { data: request, error } = await db.from('ledger_join_requests').select('ledger_id,display_name').eq('id', requestId).eq('user_id', user.id).eq('status', 'pending').maybeSingle();
  if (error || !request) return;
  const admin = createAdmin(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
  const { data: owners, error: ownerError } = await admin.from('ledger_members').select('user_id').eq('ledger_id', request.ledger_id).eq('role', 'owner');
  if (ownerError || !owners?.length) return;
  await notifyUsers(request.ledger_id, owners.map(owner => owner.user_id), { title: '가계부 참여 요청', body: `${request.display_name}님이 참여를 요청했어요.`, url: '/settings' });
}
