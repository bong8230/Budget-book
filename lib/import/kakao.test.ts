import { expect, it } from 'vitest';
import { isKakao, isKakaoMoney } from './kakao';

it('recognizes the KakaoTalk app', () => {
  expect(isKakao('카카오톡 com.kakao.talk')).toBe(true);
  expect(isKakao('신한 SOL페이 com.shcard.smartpay')).toBe(false);
  expect(isKakao(null)).toBe(false);
});
it('keeps only money that actually moved', () => {
  expect(isKakaoMoney('행복저축은행\n홍길동님 12/20,09:00분 입금 356원, 잔액 325,048원,결산이자.')).toBe(true);
  expect(isKakaoMoney('카카오뱅크\n홍길동님이 50,000원을 보냈어요. 이체 완료')).toBe(true);
  expect(isKakaoMoney('토스페이\n행복상점 12,000원 결제 완료')).toBe(true);
  expect(isKakaoMoney('동네 모임방\n대출승인당일에 몇시쯤 될까요?')).toBe(false);
  expect(isKakaoMoney('동네 모임방\n줄눈하고 화장실 사용 바로 못하지 않나요?!')).toBe(false);
  expect(isKakaoMoney('뉴스방\n<오늘 꼭 알아야 할 5가지> 결제 시스템 개편')).toBe(false);
  expect(isKakaoMoney('동네 모임방\n신한카드로 30,000원 결제했어')).toBe(false);
  expect(isKakaoMoney('홍길동\n30,000원 입금했어')).toBe(false);
  expect(isKakaoMoney('KB국민카드\n행복상점 12,000원 승인')).toBe(true);
  expect(isKakaoMoney('[행복캐피탈] 홍길동 고객님 12월25일 납부하실 금액입니다. 원금 : 300,000원 결제금 입금 후 잔고 유지바랍니다.')).toBe(false);
});
