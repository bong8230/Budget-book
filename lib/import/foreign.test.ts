import { afterEach, expect, it, vi } from 'vitest';
import { matchPaymentMethod } from '@/lib/rules/match';
import type { PaymentMethod } from '@/lib/db/types';
import { estimateWon, foreignAmount } from './foreign';
import { importTime, parseNotification } from './parse';

const toss = '22 USD 결제\n토스뱅크 체크카드 | HAPPY* STORE SUB 잔액 0 USD';
const received = new Date('2026-12-19T16:49:41Z');
afterEach(() => vi.unstubAllGlobals());

it('reads a Toss foreign payment except for the won amount', () => {
  expect(parseNotification(toss, received, true)).toEqual({ type: 'expense', amount: null, occurred_on: '2026-12-20', merchant: 'HAPPY* STORE SUB' });
  expect(importTime(toss, received, '2026-12-20')).toBe('01:49');
});
it('reads a Toss won payment completely', () =>
  expect(parseNotification('12,000원 결제\n토스뱅크 체크카드 | 행복상점 잔액 3,000원', received, true)).toEqual({ type: 'expense', amount: 12000, occurred_on: '2026-12-20', merchant: '행복상점' }));
it('uses the received date only for live notifications without any date', () => {
  expect(parseNotification('결제 100원', received).occurred_on).toBeNull();
  expect(parseNotification('결제 100원 2026-02-31', received, true).occurred_on).toBeNull();
  expect(parseNotification('결제 100원 12/18', received, true).occurred_on).toBe('2026-12-18');
  expect(importTime('결제 100원 12/18', received, '2026-12-18')).toBeNull();
});
it('leaves the date empty for payments that have not happened', () => {
  for (const word of ['예정', '거절', '실패']) expect(parseNotification(`결제 ${word} 5,000원`, received, true).occurred_on).toBeNull();
});
it('does not take a foreign amount for a date, nor the estimated won for the amount', () => {
  expect(parseNotification('12.10 USD 결제', received, true).occurred_on).toBe('2026-12-20');
  expect(parseNotification('20USD 결제 예상원화 28,000원', received, true).amount).toBeNull();
});
it.each([
  [toss, { amount: 22, currency: 'USD' }],
  ['해외승인 USD 20.00 예상원화 28,000원', { amount: 20, currency: 'USD' }],
  ['승인 $1,234.50', { amount: 1234.5, currency: 'USD' }],
  ['승인 12달러 잔액 40달러', { amount: 12, currency: 'USD' }],
  ['승인 3,000엔', { amount: 3000, currency: 'JPY' }],
  ['승인 3 USD 5 USD', null],
  ['승인 3,000원', null],
])('reads the foreign amount: %s', (text, result) => expect(foreignAmount(text)).toEqual(result));
it('estimates won, and gives up quietly when the rate is unavailable', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(Response.json({ rates: { KRW: 1345.05 } })).mockResolvedValueOnce(new Response('', { status: 500 })).mockRejectedValueOnce(new Error('down')));
  const usd = { amount: 22, currency: 'USD' };
  expect(await estimateWon(usd, '2026-12-19')).toBe(29591);
  expect(await estimateWon(usd, '2026-12-19')).toBeNull();
  expect(await estimateWon(usd, '2026-12-19')).toBeNull();
});
it('matches a payment method by every word of its name', () => {
  const method = (id: string, name: string) => ({ id, name, keywords: [], archived_at: null }) as unknown as PaymentMethod;
  const methods = [method('1', '이체'), method('2', '토스 체크카드'), method('3', '신한 신용카드')];
  expect(matchPaymentMethod(toss, methods)?.id).toBe('2');
  expect(matchPaymentMethod('이체 결제', methods)).toBeNull();
  // 카드사 이름만 적힌 알림. 같은 카드사 카드가 둘이면 고르지 않는다
  const samsung = [method('4', '삼성 신용카드')];
  expect(matchPaymentMethod('삼성카드 승인 4,500원', samsung)?.id).toBe('4');
  expect(matchPaymentMethod('삼성카드 승인 4,500원', [...samsung, method('5', '삼성 체크카드')])).toBeNull();
  expect(matchPaymentMethod('신한 체크카드 승인 4,500원', methods)).toBeNull();
});

it('reads the payment, not the cashback, from a Toss notice', () => {
  const text = '500원 캐시백\n24,940원 결제 | 행복상점(행복페이)_나이스 잔액 197,305원(토스뱅크 체크카드)';
  expect(parseNotification(text, received, true)).toEqual({ type: 'expense', amount: 24940, occurred_on: '2026-12-20', merchant: '행복상점(행복페이)_나이스' });
  expect(parseNotification('500원 캐시백 입금', received, true).amount).toBe(500);
  expect(parseNotification('24,940원 결제\n캐시백 500원', received, true).amount).toBe(24940);
  // 어느 쪽 금액인지 헷갈리면 비워 둔다
  expect(parseNotification('24,940원 캐시백 500원 결제', received, true).amount).toBeNull();
});
