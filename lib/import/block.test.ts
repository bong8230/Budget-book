import { describe, expect, it } from 'vitest';
import { importSender, importShape, isBlocked } from './block';

const app = '카카오톡 com.kakao.talk';
const interest = (n: number) => `OK저축은행\n홍길동님 12/${n},09:00분 입금 ${n}56원, 잔액 325,048원,결산이자. (주)오케이저축은행`;

describe('import blocks', () => {
  it('reads the sender from the first line, without hidden marks', () => {
    expect(importSender('\u200e네이버페이\n\u200e행복상점에서 10,000원 결제되었습니다.')).toBe('네이버페이');
    expect(importSender('  \n  ')).toBeNull();
  });
  it('treats texts that differ only in numbers as the same shape', () => {
    expect(importShape(interest(20))).toBe(importShape(interest(21)));
    expect(importShape('입금  1원\n잔액 2원')).toBe('입금 #원 잔액 #원');
  });
  it('blocks by sender or by shape, only for the same app', () => {
    const sender = [{ kind: 'sender' as const, app_name: app, value: '동네 모임방' }];
    expect(isBlocked(sender, app, '동네 모임방\n오늘 3시에 결제하고 만나요')).toBe(true);
    expect(isBlocked(sender, '문자', '동네 모임방\n오늘 3시에 결제하고 만나요')).toBe(false);
    const shape = [{ kind: 'shape' as const, app_name: app, value: importShape(interest(20)) }];
    expect(isBlocked(shape, app, interest(27))).toBe(true);
    expect(isBlocked(shape, app, 'OK저축은행\n홍길동님 12/21,09:00분 출금 50,000원, 잔액 275,048원,행복상점. (주)오케이저축은행')).toBe(false);
    expect(isBlocked([{ kind: 'shape', app_name: null, value: '출금 #원' }], undefined, '출금 5원')).toBe(true);
  });
});
