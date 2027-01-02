import { expect, it } from 'vitest';
import { monthlyDue, paidThroughChoices, paymentsLeft, recurringProgress } from './remaining';
import type { RecurringItem } from '@/lib/db/types';
const item = (o: Partial<RecurringItem>) => ({ frequency: 'monthly', start_date: '2026-12-01', day_of_month: 1, end_date: null, max_count: null, ...o }) as RecurringItem;

it('84회 중 17회를 2026년 12월 1일까지 냈으면 2032년 7월 1일에 끝난다', () => {
  const end = monthlyDue('2026-12-01', 84 - 17, 1);
  expect(end).toBe('2032-07-01');
  expect(recurringProgress(item({ end_date: end, total_count: 84 }), '2026-12-20')).toEqual({ left: 67, total: 84, end });
  // 1월 1일이 지나면 저절로 한 회 줄어든다
  expect(recurringProgress(item({ end_date: end, total_count: 84 }), '2027-01-02')).toEqual({ left: 66, total: 84, end });
});
it('그 달에 없는 날은 말일로 맞추고 다음 달에는 원래 날로 돌아온다', () => {
  expect(monthlyDue('2027-01-31', 1, 31)).toBe('2027-02-28');
  expect(monthlyDue('2027-02-28', 1, 31)).toBe('2027-03-31');
});
it('어디까지 냈는지는 오늘까지의 마지막 결제일을 먼저 고른다', () => {
  expect(paidThroughChoices(1, '2027-01-02')).toMatchObject({ latest: '2027-01-01', dates: ['2027-02-01', '2027-01-01', '2026-12-01', '2026-11-01', '2026-10-01', '2026-09-01', '2026-08-01'] });
  expect(paidThroughChoices(31, '2027-01-02').latest).toBe('2026-12-31');
});
it('남은 금액으로 남은 횟수와 마지막 회차 금액을 구한다', () => {
  expect(paymentsLeft(1000000, 300000)).toEqual({ count: 4, last: 100000 });
  expect(paymentsLeft(900000, 300000)).toEqual({ count: 3, last: 300000 });
});
it('끝이 없으면 없음, 횟수로 정했으면 그 횟수를 쓴다', () => {
  expect(recurringProgress(item({}), '2027-01-02')).toBeNull();
  expect(recurringProgress(item({ max_count: 3 }), '2027-01-02')).toEqual({ left: 1, total: 3, end: '2027-02-01' });
});
