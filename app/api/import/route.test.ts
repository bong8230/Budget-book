import { beforeEach, expect, it, vi } from 'vitest';
import { POST } from './route';

const mocks = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn(), touch: vi.fn(), notify: vi.fn(), autoShared: false, blocks: [] as object[] }));
vi.mock('@supabase/supabase-js', () => ({ createClient: () => ({ from: mocks.from, rpc: mocks.rpc }) }));
vi.mock('@/lib/db/queries', () => ({
  listCategories: async () => ({ data: [] }), merchantCategoryHistory: async () => new Map(),
}));
vi.mock('@/lib/push/notify', () => ({ notifyUsers: mocks.notify }));

const event = {
  schema_version: 1, event_id: 'example-1', device_id: 'phone', device_code: 'code', message_type: 'notification',
  occurred_at: '2026-12-19T18:00:00+09:00', source: 'com.example.card', source_name: '예시카드',
  title: '카드 승인', text: '행복 약국\n3,000원',
};
function post(body: object, token = 'a'.repeat(64)) {
  return POST(new Request('https://local.test/api/import', { method: 'POST', body: JSON.stringify(body),
    headers: { authorization: 'Bearer ' + token } }));
}
const receipt = { status: 'accepted', event_id: event.event_id };

beforeEach(() => {
  vi.resetAllMocks();
  mocks.from.mockImplementation((table: string) => {
    const data = table === 'device_tokens' ? { id: 'd', owner_id: 'u', ledger_id: 'l' }
      : table === 'imports' ? { auto_shared: mocks.autoShared }
      : table === 'import_blocks' ? mocks.blocks
      : table === 'ledger_members' ? [{ user_id: 'u', display_name: '홍길동' }, { user_id: 'p', display_name: '짝' }]
      : table === 'payment_methods' ? [{ id: 'card', name: '', keywords: ['예시카드'], archived_at: null }] : [];
    const query = { data, select: () => query, eq: () => query, is: () => query, or: () => query, order: () => query,
      maybeSingle: () => query, update: mocks.touch };
    mocks.touch.mockReturnValue(query);
    return query;
  });
  mocks.rpc.mockImplementation(async (name: string) => ({ data: name === 'consume_import_limit' ? true : 'pending' }));
});

it('authenticates a connection test, touches the token and skips ingestion', async () => {
  expect((await post({ ...event, message_type: 'test' }, 'invalid')).status).toBe(401);
  const res = await post({ ...event, message_type: 'test' });
  expect(res.ok).toBe(true);
  expect(await res.json()).toEqual(receipt);
  expect(mocks.touch).toHaveBeenCalledWith({ last_used_at: expect.any(String) });
  expect(mocks.rpc).not.toHaveBeenCalled();
  expect(mocks.notify).not.toHaveBeenCalled();
});

it('ingests a notification with an image, confirms retries and reuses its dedupe hash', async () => {
  const payload = { ...event, images: [{ data_base64: 'x'.repeat(60_000) }] };
  expect(await (await post(payload)).json()).toEqual(receipt);
  mocks.rpc.mockImplementation(async (name: string) => ({ data: name === 'consume_import_limit' ? true : 'duplicate' }));
  expect(await (await post(payload)).json()).toEqual(receipt);
  const calls = mocks.rpc.mock.calls.filter(([name]) => name === 'ingest_import');
  expect(calls).toHaveLength(2);
  expect(calls[0][1]).toMatchObject({ source_value: 'notification', raw_value: '카드 승인\n행복 약국\n3,000원',
    merchant_value: '행복 약국', amount_value: 3000, payment_value: 'card', received_value: '2026-12-19T09:00:00.000Z' });
  expect(calls[0][1].app_value).toContain('com.example.card');
  expect(calls[1][1].hash_value).toBe(calls[0][1].hash_value);
  expect(JSON.stringify(calls)).not.toContain('data_base64');
});

it('confirms skipped events and preserves the legacy response', async () => {
  expect(await (await post({ ...event, message_type: 'sms', source: 'android', title: undefined, text: '안녕하세요' })).json()).toEqual(receipt);
  expect(await (await post({ source: 'sms', text: '안녕하세요' })).json()).toEqual({ status: 'skipped' });
});
it('skips notifications the owner chose to keep ignoring', async () => {
  await post(event);
  const app = mocks.rpc.mock.calls.find(([name]) => name === 'ingest_import')![1].app_value;
  mocks.rpc.mockClear(); mocks.notify.mockClear();
  mocks.blocks = [{ kind: 'shape', app_name: app, value: '카드 승인 행복 약국 #,#원' }];
  const res = await post(event);
  mocks.blocks = [];
  expect(await res.json()).toEqual(receipt);
  expect(mocks.rpc.mock.calls.some(([name]) => name === 'ingest_import')).toBe(false);
  expect(mocks.notify).not.toHaveBeenCalled();
});
it('takes only money notices from KakaoTalk', async () => {
  const kakao = (text: string) => post({ ...event, source: 'com.kakao.talk', source_name: '카카오톡', title: '동네 모임방', text });
  await kakao('대출승인당일에 몇시쯤 될까요?');
  expect(mocks.rpc.mock.calls.some(([name]) => name === 'ingest_import')).toBe(false);
  await kakao('30,000원 입금했어');
  expect(mocks.rpc.mock.calls.some(([name]) => name === 'ingest_import')).toBe(false);
  await post({ ...event, source: 'com.kakao.talk', source_name: '카카오톡', title: '행복저축은행', text: '홍길동님 입금 356원, 잔액 1,000원' });
  expect(mocks.rpc.mock.calls.some(([name]) => name === 'ingest_import')).toBe(true);
});
it('takes KakaoTalk notices that only say 이체 or 송금', async () => {
  for (const word of ['이체', '송금']) {
    mocks.rpc.mockClear();
    await post({ ...event, source: 'com.kakao.talk', source_name: '카카오톡', title: '행복은행', text: `50,000원 ${word} 완료` });
    expect(mocks.rpc.mock.calls.some(([name]) => name === 'ingest_import')).toBe(true);
  }
});
it('bounds the streamed body and rejects oversized text', async () => {
  expect((await post({ ...event, text: '가'.repeat(10001) })).status).toBe(400);
  expect((await post({ ...event, images: [{ data_base64: 'x'.repeat(2 * 1024 * 1024) }] })).status).toBe(413);
});

it('tells the other member only when the card is shared', async () => {
  await post(event);
  expect(mocks.notify.mock.calls.map(call => call[1])).toEqual([['u']]);
  mocks.notify.mockClear();
  mocks.autoShared = true;
  await post(event);
  mocks.autoShared = false;
  expect(mocks.notify.mock.calls.find(call => call[1][0] === 'p')?.slice(1)).toEqual([['p'], { title: '홍길동님 카드로 결제했어요', body: '3,000원 · 행복 약국', url: '/inbox' }]);
});
