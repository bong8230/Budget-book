/** 카카오톡 앱으로 온 알림인지 */
export const isKakao = (app: string | null | undefined) => /kakao|카카오톡/i.test(app ?? '');

/**
 * 카카오톡은 대화도 알림으로 오므로 돈이 실제로 오간 알림만 받는다:
 * 금액("1,000원")과 입금·출금·이체·송금·결제·승인 중 하나가 있고, 앞으로 낼 돈 안내가 아닌 것
 */
export function isKakaoMoney(text: string): boolean {
  return /\d[\d,]*\s*원/.test(text)
    && /입금|출금|이체|송금|결제|승인/.test(text)
    && !/납부하실|결제하실|결제\s*예정|출금\s*예정|이체\s*예정|청구\s*예정|납부\s*예정/.test(text);
}
