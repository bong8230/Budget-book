/** 카카오톡 앱으로 온 알림인지 */
export const isKakao = (app: string | null | undefined) => /kakao|카카오톡/i.test(app ?? '');

import { importSender } from './block';

/** 보낸 곳(알림 첫 줄)이 은행·카드·페이 같은 금융 채널 이름인지. 빠진 곳이 있으면 여기에 더한다 */
const FINANCE = /은행|뱅크|뱅킹|카드|페이|pay|저축|캐피탈|증권|금고|보험|토스|농협|신협|수협|우체국|새마을|(?<![A-Za-z])(?:KB|NH|IBK|SC)(?![a-z])/i;

/**
 * 카카오톡은 대화도 알림으로 오므로 돈이 실제로 오간 알림만 받는다:
 * 보낸 곳이 금융 채널이고, 금액("1,000원")과 입금·출금·이체·송금·결제·승인 중 하나가 있고, 앞으로 낼 돈 안내가 아닌 것
 */
export function isKakaoMoney(text: string): boolean {
  return FINANCE.test(importSender(text) ?? '')
    && /\d[\d,]*\s*원/.test(text)
    && /입금|출금|이체|송금|결제|승인/.test(text)
    && !/납부하실|결제하실|결제\s*예정|출금\s*예정|이체\s*예정|청구\s*예정|납부\s*예정/.test(text);
}
