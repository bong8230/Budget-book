import { afterEach, expect, it, vi } from 'vitest';
import { recurringNotices } from './notice';
import { GET } from '@/app/api/cron/recurring/route';

const mocks = vi.hoisted(() => ({ from: vi.fn(), notify: vi.fn() }));
vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({ rpc: async () => ({ data: [] }), from: mocks.from }),
}));
vi.mock('@/lib/push/notify', () => ({ notifyUsers: mocks.notify }));
vi.mock('next/server', async importOriginal => ({ ...await importOriginal<typeof import('next/server')>(), after: vi.fn() }));
afterEach(() => vi.unstubAllEnvs());

function entry(id: number, ledger: string, name: string, amount = 80000) {
  return { transaction_id: String(id), ledger_id: ledger, item_name: name, amount };
}

it('가계부별로 나누고 한 건이면 기존 제목과 금액을 유지한다', () => {
  expect(recurringNotices([])).toEqual([]);
  const [a, b] = recurringNotices([entry(1, 'a', '관리비'), entry(2, 'b', '관리비'), entry(3, 'a', '관리비', 70000)]);
  expect(a).toEqual({ ledgerId: 'a', transactionIds: ['1', '3'], payload: { title: '자동 등록 2건', body: '관리비 2건', url: '/transactions' } });
  expect(b.payload).toEqual({ title: '자동 등록', body: '관리비 80,000원', url: '/transactions' });
});

it('세 이름까지만 보여 주고 남은 거래 건수를 센다', () => {
  const names = ['자동차 할부비', '관리비', '자동차 할부비', '보험', '급여', '급여', '연금'];
  const [notice] = recurringNotices(names.map((name, i) => entry(i, 'a', name)));
  expect(notice.payload.title).toBe('자동 등록 7건');
  expect(notice.payload.body).toBe('자동차 할부비 2건, 관리비 80,000원, 보험 80,000원 외 3건');
});

it('실패한 가계부는 다음 실행에서 재시도하고 성공한 거래만 100건씩 지운다', async () => {
  vi.stubEnv('CRON_SECRET', 'test');
  const rows = Array.from({ length: 205 }, (_, i) => entry(i, i < 203 ? 'a' : 'b', '관리비'));
  const pending = new Set(rows.map(row => row.transaction_id));
  const remove = vi.fn(async (_column: string, ids: string[]) => {
    ids.forEach(id => pending.delete(id));
    return { error: null };
  });
  mocks.from.mockImplementation(table => {
    if (table === 'ledger_members') return { select: () => ({ in: () => ({ data: [
      { ledger_id: 'a', user_id: 'first' }, { ledger_id: 'b', user_id: 'second' },
    ] }) }) };
    const query = { order: () => query, limit: () => ({ data: rows.filter(r => pending.has(r.transaction_id)) }) };
    return { select: () => query, delete: () => ({ in: remove }) };
  });
  mocks.notify.mockResolvedValue({ failed: 0 }).mockResolvedValueOnce({ failed: 0 }).mockResolvedValueOnce({ failed: 1 });
  const call = () => GET(new Request('https://test.local/api/cron/recurring', { headers: { authorization: 'Bearer test' } }));
  const first = await call();
  expect(first.status).toBe(503);
  expect(await first.json()).toEqual({ created: 0, notificationFailures: 2 });
  expect(mocks.notify.mock.calls.map(([ledger, users]) => [ledger, users])).toEqual([['a', ['first']], ['b', ['second']]]);
  expect(remove.mock.calls.map(([, ids]) => ids.length)).toEqual([100, 100, 3]);
  expect([...pending]).toEqual(['203', '204']);
  const retry = await call();
  expect(retry.status).toBe(200);
  expect(await retry.json()).toEqual({ created: 0, notificationFailures: 0 });
  expect(mocks.notify).toHaveBeenCalledTimes(3);
  expect(mocks.notify.mock.lastCall?.[0]).toBe('b');
  expect(pending.size).toBe(0);
});
