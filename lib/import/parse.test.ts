import { describe, expect, it } from 'vitest';
import { notificationTime, parseNotification } from '@/lib/import/parse';
import { dedupeHash } from '@/lib/import/dedupe';
import { calculateBudget } from '@/lib/budget';
describe('import parsing', () => {
  it('extracts a clear payment for review', () => expect(parseNotification('결제 12,500원 2026-11-11')).toEqual({ type: 'expense', amount: 12500, occurred_on: '2026-11-11', merchant: null }));
  it('ignores balances and leaves conflicting types empty', () => expect(parseNotification('입금 출금 3,000원 잔액 5,000원')).toMatchObject({ amount: 3000, type: null }));
  it('leaves multiple transaction amounts for review', () => expect(parseNotification('결제 3,000원 5,000원').amount).toBeNull());
  it('rejects impossible dates', () => expect(parseNotification('입금 100원 2026-02-31').occurred_on).toBeNull());
  it('reads a short date and merchant with an explicit received time', () => expect(parseNotification('카드 승인 12,300원 11/11 12:30 스타벅스', new Date('2026-11-11T03:30:00Z'))).toMatchObject({ amount: 12300, occurred_on: '2026-11-11', merchant: '스타벅스' }));
  it.each([
    ['신한카드\n승인 12,300원\n11/11 12:30 스타벅스', 12300, 'expense', '스타벅스'],
    ['삼성카드\n승인\n25,000원\n11/11 14:10 이마트', 25000, 'expense', '이마트'],
    ['KB국민카드\n승인 4,500원\n11/11 09:30 CU강남점', 4500, 'expense', 'CU강남점'],
    ['신한은행\n입금 100,000원\n11/11 09:00\n잔액 350,000원', 100000, 'income', null],
    ['KB국민은행\n출금 50,000원\n11/11 11:12\n잔액 300,000원', 50000, 'expense', null],
    ['삼성카드\n승인취소 4,500원\n11/11 09:30 CU강남점', 4500, null, 'CU강남점'],
  ])('parses notification: %s', (text, amount, type, merchant) => expect(parseNotification(text, new Date('2026-11-11T03:30:00Z'))).toMatchObject({ amount, type, merchant, occurred_on: '2026-11-11' }));
  it('does not interpret foreign currency, balance or a foreign estimated won as a transaction amount', () => {
    expect(parseNotification('삼성카드 해외승인 USD 20.00 예상원화 28,000원').amount).toBeNull();
    expect(parseNotification('신한카드 승인 12달러 잔액 40,000원').amount).toBeNull();
  });
  it('keeps uncertain merchant empty and infers year across New Year', () => {
    expect(parseNotification('KB국민카드\n승인 4,500원\n12/31 23:59',new Date('2027-01-01T00:01:00+09:00'))).toMatchObject({ merchant: null, occurred_on: '2026-12-31' });
  });
  it('recognizes an explicitly labeled merchant and Korean month/day', () => {
    expect(parseNotification('신한카드\n승인 금액: 8,900원\n가맹점: 스타벅스 강남점\n11월 11일 12:30', new Date('2026-11-11T03:30:00Z'))).toMatchObject({ type:'expense', amount:8900, occurred_on:'2026-11-11', merchant:'스타벅스 강남점' });
  });
  it('reads the Shinhan app format without taking the running total as the amount', () => {
    const text = '[신한카드(1234)승인] 홍*동\n- 승인금액: 34,420원(일시불)\n- 승인일시: 12/19 21:41\n- 가맹점명: 주식회사 행복상점\n- 누적금액: 627,599원\n\n[신한카드 1544-7000]';
    expect(parseNotification(text, new Date('2026-12-19T12:41:41Z'))).toEqual({ type: 'expense', amount: 34420, occurred_on: '2026-12-19', merchant: '주식회사 행복상점' });
  });
  it.each(['누적 627,599원', '누적이용금액 627,599원', '잔여한도: 627,599원', '잔액: 627,599원'])('ignores %s', (extra) =>
    expect(parseNotification(`카드 승인 3,000원\n${extra}`).amount).toBe(3000));
  it('keeps foreign-currency merchant without inventing a KRW amount', () => {
    expect(parseNotification('KB국민카드\n해외승인 USD 10.00\n가맹점: STORE', new Date('2026-11-11T03:30:00Z'))).toMatchObject({ amount:null, merchant:'STORE' });
  });
  it.each([
    ['신한카드 승인 8,500원 12/19 12:30 김밥천국', '12:30'],
    ['KB국민카드\n승인 4,500원\n12/31 9:05:33', '09:05'],
    ['카드 승인 3,000원 오후 2:10', '14:10'],
    ['카드 승인 3,000원 오전 12:10', '00:10'],
    ['카드 승인 3,000원 12:30 이용시간 09:00', null],
    ['카드 승인 3,000원', null],
    ['카드 승인 3,000원 25:10', null],
  ])('reads the time: %s', (text, time) => expect(notificationTime(text)).toBe(time));
  it('reads the description written after the balance', () => {
    const at = new Date('2026-12-20T00:00:10Z');
    expect(parseNotification('OK저축은행\n홍길동님 12/20,09:00분 입금 356원, 잔액 325,048원,결산이자. (주)오케이저축은행', at)).toEqual({ type: 'income', amount: 356, occurred_on: '2026-12-20', merchant: '결산이자' });
    expect(parseNotification('입금 356원, 잔액 325,048원', at).merchant).toBeNull();
  });
  it('reads the name between [출금] and the amount', () => {
    const at = new Date('2026-12-20T11:03:30Z');
    const bank = (line: string) => parseNotification(`우리WON뱅킹 입출금알림\n${line} 1002-000-000***\n계좌 잔액 546,230원 12/20 20:03:27`, at);
    expect(bank('[출금] 토스    홍길동               56,580원')).toEqual({ type: 'expense', amount: 56580, occurred_on: '2026-12-20', merchant: '토스 홍길동' });
    expect(bank('[입금] 홍길동\u00a0\u3000 56,580원')).toMatchObject({ type: 'income', amount: 56580, merchant: '홍길동' });
    expect(bank('[출금] 56,580원').merchant).toBeNull();
    expect(bank('[출금] 금액 56,580원').merchant).toBeNull();
    expect(bank('[출금] 거래금액: 56,580원').merchant).toBeNull();
    expect(bank('[출금] 1002-000 56,580원').merchant).toBeNull();
    expect(bank('[출금] 1002-***-000000 행복상점 56,580원').merchant).toBe('행복상점');
    expect(parseNotification('보험료 납입출금 50,000원').type).toBe('expense');
  });
  it('normalizes whitespace for duplicate checking', () => expect(dedupeHash('입금  1원')).toBe(dedupeHash('입금\n1원')));
  it('budgets only expenses', () => expect(calculateBudget(100, [{type:'expense',amount:40},{type:'income',amount:50}]).remaining).toBe(60));
});
