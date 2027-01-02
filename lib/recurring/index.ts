import { periodOf, periodRange } from '@/lib/period';
import type { RecurringItem, RecurringStatus, RecurringSuggestion, Transaction } from '@/lib/db/types';
const normalized = (s: string) => s.normalize('NFKC').trim().toLocaleLowerCase().replace(/\s+/g, ' ');
/** Return each occurrence in the inclusive range; count limits start at the schedule's first occurrence. */
export function dueDates(item: RecurringItem, from: string, to: string): string[] {
  const start = item.start_date;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || !/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || from > to) throw new Error('Invalid dates');
  const [year, month, day] = start.split('-').map(Number);
  const limit = item.end_date && item.end_date < to ? item.end_date : to;
  const dates: string[] = []; let count = 0;
  for (let i = 0; i < 200000; i++) {
    let date: Date;
    if (item.frequency === 'weekly') { date = new Date(`${start}T00:00:00Z`); date.setUTCDate(date.getUTCDate() + 7 * i); }
    else {
      const monthly = item.frequency !== 'yearly';
      const monthIndex = month - 1 + (monthly ? i : 12 * i);
      const first = new Date(Date.UTC(year, monthIndex, 1));
      const lastDay = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
      date = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), Math.min(monthly ? item.day_of_month : day, lastDay)));
    }
    const value = date.toISOString().slice(0, 10);
    if (value < start) continue;
    if (value > limit) break;
    count++;
    if (item.max_count != null && count > item.max_count) break;
    if (value >= from) dates.push(value);
  }
  return dates;
}
/** 키워드가 들어 있고 금액 차이가 10% 이내면 그 반복 결제로 본다 */
function looksLike(item: RecurringItem, tx: Transaction): boolean {
  const keyword = normalized(item.keyword);
  return tx.type === item.type && keyword.length > 0 && normalized(`${[tx.title, tx.memo].filter(Boolean).join(' · ')} ${tx.merchant ?? ''}`).includes(keyword) && Math.abs(Number(tx.amount) - Number(item.amount)) <= Number(item.amount) * 0.1;
}
const dayNumber = (date: string) => Date.parse(`${date}T00:00:00Z`) / 86400000;
/** 결제일에서 며칠 떨어졌는지. 매년은 날짜(월·일), 나머지는 일만 본다 */
function daysFromDue(item: RecurringItem, date: string): number {
  const [year, month, day] = date.split('-').map(Number);
  if (item.frequency === 'yearly') {
    const [, m, d] = item.start_date.split('-').map(Number);
    return Math.min(...[-1, 0, 1].map(n => Math.abs(Date.UTC(year + n, m - 1, d) / 86400000 - dayNumber(date))));
  }
  return Math.min(...[-1, 0, 1].map(n => {
    const last = new Date(Date.UTC(year, month + n, 0)).getUTCDate();
    return Math.abs(Date.UTC(year, month - 1 + n, Math.min(item.day_of_month, last)) / 86400000 - Date.UTC(year, month - 1, day) / 86400000);
  }));
}
/**
 * 지출마다 어느 반복 결제인지: 거래 id → 반복 id.
 * 반복이 등록한 내역은 그대로 잇고, 직접 적은 내역은 그 회차(매주는 한 주, 나머지는 한 달)에 등록된 것이 없을 때만 이름과 금액으로 한 건 찾는다.
 * 등록하기 전 달의 내역도 묶어야 지난달과 비교할 수 있어서 시작일은 따지지 않는다.
 * 달마다 따로 찾으므로 몇 달 치를 넘겨도 한 달만 넘겼을 때와 결과가 같다.
 */
export function recurringOf(items: RecurringItem[], transactions: Transaction[], startDay = 1): Map<string, string> {
  const byId = new Map(items.map(item => [item.id, item]));
  const out = new Map<string, string>(), filled = new Set<string>();
  const slot = (item: RecurringItem, tx: Transaction) =>
    `${item.id} ${periodOf(tx.occurred_on, startDay)} ${item.frequency === 'weekly' ? Math.floor((dayNumber(tx.occurred_on) - dayNumber(item.start_date)) / 7) : ''}`;
  for (const tx of transactions) {
    const item = tx.type === 'expense' && tx.recurring_item_id ? byId.get(tx.recurring_item_id) : undefined;
    if (!item) continue;
    out.set(tx.id, item.id);
    filled.add(slot(item, tx));
  }
  const loose = transactions.filter(tx => tx.type === 'expense' && !tx.recurring_item_id && !tx.installment_plan_id);
  // 이름이 같은 반복이 여럿이면 결제일이 가까운 쪽부터 잇는다
  const pairs = items.filter(item => item.active && item.type === 'expense').flatMap(item => loose
    .filter(tx => looksLike(item, tx) && !(item.end_date && tx.occurred_on > item.end_date))
    .map(tx => ({ item, tx, away: item.frequency === 'weekly' ? 0 : daysFromDue(item, tx.occurred_on) }))
    .filter(pair => item.frequency !== 'yearly' || pair.away <= 14));
  for (const { item, tx } of pairs.sort((a, b) => a.away - b.away)) {
    if (out.has(tx.id) || filled.has(slot(item, tx))) continue;
    out.set(tx.id, item.id);
    filled.add(slot(item, tx));
  }
  return out;
}
export type SkippedDate = { recurring_item_id: string; occurred_on: string; moved_transaction: string | null };
export function recurringStatus(items: RecurringItem[], transactions: Transaction[], month: string, startDay = 1, skipped: SkippedDate[] = []): RecurringStatus[] {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new Error('Expected YYYY-MM');
  const { from, to } = periodRange(month, startDay);
  return items.filter(item => item.active).flatMap(item => [...carriedOver(item, transactions, from, to, skipped), ...dueDates({ ...item, frequency: item.frequency ?? 'monthly', start_date: item.start_date ?? from }, from, to).flatMap(dueDate => {
    const skip = skipped.find(s => s.recurring_item_id === item.id && s.occurred_on === dueDate);
    const nextWeek = new Date(`${dueDate}T00:00:00Z`); nextWeek.setUTCDate(nextWeek.getUTCDate() + 7);
    const match = transactions.find(tx => tx.recurring_item_id === item.id && tx.occurred_on === dueDate)
      ?? (skip?.moved_transaction ? transactions.find(tx => tx.id === skip.moved_transaction) : undefined)
      ?? transactions.find(tx => {
      const inPeriod = item.frequency === 'weekly' ? tx.occurred_on >= dueDate && tx.occurred_on < nextWeek.toISOString().slice(0, 10) : tx.occurred_on >= from && tx.occurred_on <= to;
      return !tx.recurring_item_id && inPeriod && looksLike(item, tx);
    });
    if (skip && !match) return []; // 지웠거나 다른 달로 옮긴 회차
    return { item, dueDate, matchedTransactionId: match?.id ?? null, matchedOn: match?.occurred_on ?? null, matchedAmount: match ? Number(match.amount) : null };
  })]);
}
/** 지난달이 결제일이었는데 이번 달로 밀린 내역. 이번 달에 나가는 돈이라 이번 달에 센다 */
function carriedOver(item: RecurringItem, transactions: Transaction[], from: string, to: string, skipped: SkippedDate[]): RecurringStatus[] {
  return transactions.filter(tx => tx.recurring_item_id === item.id && tx.occurred_on >= from && tx.occurred_on <= to).flatMap(tx => {
    const moves = skipped.filter(s => s.recurring_item_id === item.id && s.moved_transaction === tx.id).map(s => s.occurred_on).sort();
    // 이번 달 회차에서 옮긴 것은 그 회차로 센다
    if (!moves.length || moves[0] >= from || dueDates(item, from, to).some(due => moves.includes(due))) return [];
    return [{ item, dueDate: moves[0], matchedTransactionId: tx.id, matchedOn: tx.occurred_on, matchedAmount: Number(tx.amount) }];
  });
}
export function recurringSuggestions(transactions: Transaction[], items: RecurringItem[], months: string[]): RecurringSuggestion[] {
  const groups = new Map<string, Transaction[]>();
  for (const tx of transactions) {
    const key = normalized(tx.merchant ?? '');
    if (tx.type !== 'expense' || !key || !months.includes(tx.occurred_on.slice(0, 7))) continue;
    groups.set(key, [...(groups.get(key) ?? []), tx]);
  }
  const existing = new Set(items.map(item => normalized(item.keyword)));
  const out: RecurringSuggestion[] = [];
  for (const [key, values] of groups) {
    if (existing.has(key)) continue;
    const sorted = values.toSorted((a, b) => a.amount - b.amount);
    let best: Transaction[] = [];
    for (const center of sorted) {
      const cluster = sorted.filter(v => Math.abs(v.amount - center.amount) <= center.amount * 0.1);
      if (new Set(cluster.map(v => v.occurred_on.slice(0, 7))).size > new Set(best.map(v => v.occurred_on.slice(0, 7))).size) best = cluster;
    }
    const count = new Set(best.map(v => v.occurred_on.slice(0, 7))).size;
    if (count >= 2) out.push({ merchant: best[0].merchant!, keyword: key, amount: best[Math.floor(best.length / 2)].amount, months: count });
  }
  return out;
}
