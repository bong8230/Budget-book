import { expect, it } from 'vitest';
import { recurringOf } from '@/lib/recurring';
import type { RecurringItem, Transaction } from '@/lib/db/types';
const item = (o: Partial<RecurringItem> = {}) => ({ id: 'r1', type: 'expense', amount: 10000, keyword: '통신비', frequency: 'monthly', day_of_month: 5, start_date: '2026-12-05', end_date: null, active: true, ...o }) as RecurringItem;
const tx = (id: string, o: Partial<Transaction> = {}) => ({ id, type: 'expense', amount: 10000, occurred_on: '2026-12-05', title: '통신비', memo: '', merchant: null, ...o }) as Transaction;
const result = (items: RecurringItem[], txs: Transaction[], startDay?: number) => Object.fromEntries(recurringOf(items, txs, startDay));

it('반복이 등록한 내역은 이름이나 금액을 고쳐도 그 반복으로 묶는다', () => {
  expect(result([item()], [tx('a', { recurring_item_id: 'r1', title: '다른 이름', amount: 50000 })])).toEqual({ a: 'r1' });
});
it('직접 적은 내역은 이름과 금액이 맞을 때만 묶는다', () => {
  expect(result([item()], [tx('a', { amount: 10900 }), tx('b', { occurred_on: '2026-11-05', amount: 12000 }), tx('c', { occurred_on: '2026-10-05', title: '점심' })])).toEqual({ a: 'r1' });
});
it('한 달에 한 건만 묶고, 등록된 회차가 있는 달은 다른 내역을 더하지 않는다', () => {
  expect(result([item()], [tx('a'), tx('b')])).toEqual({ a: 'r1' });
  expect(result([item()], [tx('a'), tx('b', { recurring_item_id: 'r1' }), tx('c', { occurred_on: '2026-11-05' })])).toEqual({ b: 'r1', c: 'r1' });
});
it('한 달은 가계부의 시작일을 따른다', () => {
  expect(result([item()], [tx('a', { occurred_on: '2026-12-24' }), tx('b', { occurred_on: '2026-12-25' })], 25)).toEqual({ a: 'r1', b: 'r1' });
});
it('매주 나가는 돈은 한 주에 한 건씩 묶고, 등록된 주만 건너뛴다', () => {
  expect(result([item({ frequency: 'weekly' })], [tx('a', { recurring_item_id: 'r1' }), tx('b', { occurred_on: '2026-12-06' }), tx('c', { occurred_on: '2026-12-12' })])).toEqual({ a: 'r1', c: 'r1' });
  expect(result([item({ frequency: 'weekly' })], [tx('a'), tx('b', { occurred_on: '2026-12-12' })])).toEqual({ a: 'r1', b: 'r1' });
});
it('이름이 같은 반복 두 개는 서로 다른 내역에 하나씩 묶는다', () => {
  expect(result([item(), item({ id: 'r2' })], [tx('a'), tx('b')])).toEqual({ a: 'r1', b: 'r2' });
});
it('이름이 같으면 결제일이 가까운 내역에 묶는다', () => {
  expect(result([item(), item({ id: 'r2', day_of_month: 25 })], [tx('late', { occurred_on: '2026-12-25' }), tx('early')])).toEqual({ early: 'r1', late: 'r2' });
});
it('매년 나가는 돈은 그 무렵의 내역만, 끝난 반복은 끝난 날까지만 묶는다', () => {
  expect(result([item({ frequency: 'yearly' })], [tx('a', { occurred_on: '2026-11-05' }), tx('b', { occurred_on: '2025-12-08' })])).toEqual({ b: 'r1' });
  expect(result([item({ end_date: '2026-11-30' })], [tx('a'), tx('b', { occurred_on: '2026-11-05' })])).toEqual({ b: 'r1' });
});
it('수입, 할부, 멈춘 반복은 이름으로 묶지 않는다', () => {
  expect(result([item()], [tx('a', { installment_plan_id: 'p' }), tx('b', { type: 'income' })])).toEqual({});
  expect(result([item({ active: false })], [tx('a')])).toEqual({});
});
