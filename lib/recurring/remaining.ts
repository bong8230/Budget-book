import type { RecurringItem, Transaction } from '@/lib/db/types';
import { dueDates, recurringOf } from './index';

/** DB 의 create_installment 와 같아야 한다 */
export const MAX_INSTALLMENT_MONTHS = 120;

/** 기준 날짜가 속한 달에서 months 만큼 옮긴 달의 결제일. 그 달에 없는 날이면 말일 */
export function monthlyDue(base: string, months: number, day: number): string {
  const [year, month] = base.split('-').map(Number);
  const last = new Date(Date.UTC(year, month + months, 0)).getUTCDate();
  return new Date(Date.UTC(year, month - 1 + months, Math.min(day, last))).toISOString().slice(0, 10);
}
/**
 * 어디까지 냈는지 고를 결제일 (최근 것이 먼저)과 미리 골라 둘 날짜.
 * 아직 시작하지 않았거나 한 번도 내지 않았으면 첫 결제일의 한 달 전부터 센다
 */
export function paidThroughChoices(startDate: string, today: string, paid: number | null = null): { dates: string[]; latest: string } {
  const day = Number(startDate.slice(8));
  const before = monthlyDue(startDate, -1, day);
  const passed = monthlyDue(today, monthlyDue(today, 0, day) <= today ? 0 : -1, day);
  const latest = startDate > today || paid === 0 ? before : passed;
  const from = startDate > today ? before : passed;
  const dates = [0, -1, -2, -3, -4, -5].map(n => monthlyDue(from, n, day));
  return { dates: dates.includes(latest) ? dates : [...dates, latest], latest };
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
/** 그날 나간 돈이 몇 회차인지. 총 횟수를 모르거나 반복을 시작하기 전이면 null */
export function roundOf(item: RecurringItem, paidOn: string): { round: number; total: number } | null {
  // 결제일보다 조금 일찍 빠져도 그 회차로 센다
  const reach = new Date(`${paidOn}T00:00:00Z`);
  reach.setUTCDate(reach.getUTCDate() + (item.frequency === 'weekly' ? 1 : 3));
  const until = reach.toISOString().slice(0, 10);
  const progress = recurringProgress(item, until);
  if (!progress?.total || until < dueDates(item, item.start_date, progress.end)[0]) return null;
  return { round: progress.total - progress.left, total: progress.total };
}
/** 거래 id → 회차. 이름과 금액으로 찾은 지출도 포함한다 */
export function roundsOf(items: RecurringItem[], transactions: Transaction[], startDay = 1): Map<string, { round: number; total: number }> {
  const counted = new Map(items.filter(item => item.total_count || item.max_count).map(item => [item.id, item]));
  if (!counted.size) return new Map();
  const owners = recurringOf(items, transactions, startDay);
  return new Map(transactions.flatMap(tx => {
    const item = counted.get(owners.get(tx.id) ?? tx.recurring_item_id ?? '');
    const round = item && roundOf(item, tx.occurred_on);
    return round ? [[tx.id, round] as const] : [];
  }));
}
