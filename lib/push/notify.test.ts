import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ keep: vi.fn(), getUser: vi.fn(), getRequest: vi.fn(), adminCreate: vi.fn(), send: vi.fn() }));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/db/server', () => ({ createClient: async () => ({ auth: { getUser: mocks.getUser }, from: () => {
  const query = { select() { return this; }, eq() { return this; }, maybeSingle: mocks.getRequest };
  return query;
} }) }));
vi.mock('@supabase/supabase-js', () => ({ createClient: mocks.adminCreate }));
// 실제 패키지에 있는 이름만 흉내 낸다 (default export 없음)
vi.mock('web-push', async (original) => ({ ...(await original<Record<string, unknown>>()), sendNotification: mocks.send }));
import { generateVAPIDKeys } from 'web-push';
import { notifyJoinRequest, notifyUsers } from '@/lib/push/notify';

describe('join request notifications', () => {
  beforeEach(() => { vi.clearAllMocks(); });
  it('does not use service access for an unauthenticated requester', async () => {
    mocks.getUser.mockResolvedValue({ data: { user: null } });
    await notifyJoinRequest('request');
    expect(mocks.adminCreate).not.toHaveBeenCalled();
  });
  it('does not use service access when the pending request is not visible', async () => {
    mocks.getUser.mockResolvedValue({ data: { user: { id:'user' } } });
    mocks.getRequest.mockResolvedValue({ data: null, error: null });
    await notifyJoinRequest('other-request');
    expect(mocks.adminCreate).not.toHaveBeenCalled();
  });
});

describe('notifyUsers', () => {
  const subscriptions = [{ id: 's1', endpoint: 'https://fcm.googleapis.com/x', p256dh: 'p', auth: 'a' }];
  const notices = { insert: mocks.keep, delete: () => ({ eq: () => ({ lt: async () => ({ error: null }) }) }) };
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.keep.mockResolvedValue({ error: null });
    const keys = generateVAPIDKeys();
    vi.stubEnv('NEXT_PUBLIC_VAPID_PUBLIC_KEY', keys.publicKey);
    vi.stubEnv('VAPID_PRIVATE_KEY', keys.privateKey);
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'http://db');
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'key');
    mocks.adminCreate.mockReturnValue({ from: (table: string) => table === 'notices' ? notices : ({ select: () => ({ eq: () => ({ in: async () => ({ data: subscriptions, error: null }) }) }) }) });
  });
  it('sends to every subscription with the real web-push exports', async () => {
    mocks.send.mockResolvedValue({ statusCode: 201 });
    expect(await notifyUsers('ledger', ['user'], { title: 't', body: 'b', url: '/' })).toEqual({ attempted: 1, failed: 0, expired: 0 });
    expect(mocks.send).toHaveBeenCalledOnce();
    expect(mocks.keep).toHaveBeenCalledWith([{ ledger_id: 'ledger', user_id: 'user', title: 't', body: 'b', url: '/' }]);
  });
  it('still sends when the history cannot be saved', async () => {
    mocks.keep.mockRejectedValue(new Error('down'));
    mocks.send.mockResolvedValue({ statusCode: 201 });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await notifyUsers('ledger', ['user'], { title: 't', body: 'b', url: '/' })).toEqual({ attempted: 1, failed: 0, expired: 0 });
  });
  it('reports a failed delivery', async () => {
    mocks.send.mockRejectedValue(Object.assign(new Error('forbidden'), { statusCode: 403 }));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await notifyUsers('ledger', ['user'], { title: 't', body: 'b', url: '/' })).toEqual({ attempted: 1, failed: 1, expired: 0 });
  });
  it('removes an expired device and does not count it as delivered', async () => {
    const remove = vi.fn(async () => ({ error: null }));
    mocks.adminCreate.mockReturnValue({ from: (table: string) => table === 'notices' ? notices : ({ select: () => ({ eq: () => ({ in: async () => ({ data: subscriptions, error: null }) }) }), delete: () => ({ eq: remove }) }) });
    mocks.send.mockRejectedValue(Object.assign(new Error('gone'), { statusCode: 410 }));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await notifyUsers('ledger', ['user'], { title: 't', body: 'b', url: '/' })).toEqual({ attempted: 1, failed: 0, expired: 1 });
    expect(remove).toHaveBeenCalledWith('id', 's1');
  });
  it('can target a single device', async () => {
    mocks.send.mockResolvedValue({ statusCode: 201 });
    expect(await notifyUsers('ledger', ['user'], { title: 't', body: 'b', url: '/' }, 'https://fcm.googleapis.com/other')).toEqual({ attempted: 0, failed: 0, expired: 0 });
    expect(mocks.send).not.toHaveBeenCalled();
    expect(mocks.keep).not.toHaveBeenCalled();
  });
});
