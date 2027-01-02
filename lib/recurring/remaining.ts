import type { RecurringItem } from '@/lib/db/types';
import { dueDates } from './index';

/** 기준 날짜가 속한 달에서 months 만큼 옮긴 달의 결제일. 그 달에 없는 날이면 말일 */
export function monthlyDue(base: string, months: number, day: number): string {
  const [year, month] = base.split('-').map(Number);
  const last = new Date(Date.UTC(year, month + months, 0)).getUTCDate();
  return new Date(Date.UTC(year, month - 1 + months, Math.min(day, last))).toISOString().slice(0, 10);
}
/** 어디까지 냈는지 고를 결제일. 다음 결제일부터 지난 6번까지, 최근 것이 먼저다 */
export function paidThroughChoices(day: number, today: string): { dates: string[]; latest: string } {
  const offset = monthlyDue(today, 0, day) <= today ? 0 : -1;
  return { dates: [1, 0, -1, -2, -3, -4, -5].map(n => monthlyDue(today, offset + n, day)), latest: monthlyDue(today, offset, day) };
}
/** 남은 금액을 다 내려면 몇 번 더 내야 하는지와 마지막 회차의 금액 */
export function paymentsLeft(balance: number, amount: number): { count: number; last: number } {
  const count = Math.ceil(balance / amount);
  return { count, last: balance - amount * (count - 1) };
}
/** 끝이 정해진 반복이 몇 회차까지 왔고 언제 끝나는지. 끝이 없으면 null */
export function recurringProgress(item: RecurringItem, today: string): { left: number; total: number | null; end: string } | null {
  if (!item.end_date && !item.max_count) return null;
  // 횟수로 정한 반복은 그 횟수에서 멈추므로 끝 날짜를 넉넉히 준다 (매년 600회까지)
  const all = dueDates(item, item.start_date, item.end_date ?? '2999-12-31');
  if (!all.length) return null;
  const left = all.filter(due => due > today).length;
  return { left, total: item.max_count ?? (item.total_count && item.total_count >= left ? item.total_count : null), end: all[all.length - 1] };
}
