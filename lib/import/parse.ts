import type { TransactionType } from '@/lib/db/types';
import { FOREIGN_PATTERN } from './foreign';
export type ParsedImport = { type: TransactionType | null; amount: number | null; occurred_on: string | null; merchant: string | null };
const seoul = (at: Date) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul', dateStyle: 'short', timeStyle: 'short' }).format(at).split(' ');
/**
 * Conservative parsing: ambiguous or absent fields stay empty for manual review.
 * live: 결제 직후 온 알림. 원문에 날짜가 아예 없으면 받은 날짜를 쓴다
 */
export function parseNotification(text: string, receivedAt?: Date, live = false): ParsedImport {
  // "입출금알림", "입출금통장"의 '출금'은 종류가 아니다
  const kind = text.replace(/(?<![가-힣])입출금/g, ' ');
  const income = /입금/.test(kind);
  const expense = /출금|결제|승인|사용/.test(kind);
  const type = /취소/.test(text) || income === expense ? null : income ? 'income' : 'expense';
  const amounts = [...text.matchAll(/(?:^|[^\d])([\d,]+)\s*원/g)].filter(m => !/(?:잔액|누적|한도)[가-힣]{0,6}\s*[:：]?\s*$/.test(text.slice(Math.max(0, m.index! - 20), m.index! + 1)));
  // "500원 캐시백 / 24,940원 결제": 덤으로 적힌 금액은 뺀다. 그것뿐이면 그대로 쓴다
  const paid = amounts.filter(m => !/^[ \t]*(?:캐시백|적립)(?![ \t]*[:：]?[ \t]*\d)/.test(text.slice(m.index! + m[0].length)) && !/(?<!원[ \t]*)(?:캐시백|적립)[ \t]*[:：]?[ \t]*$/.test(text.slice(Math.max(0, m.index! - 20), m.index! + 1)));
  const candidates = (paid.length ? paid : amounts).map(m => Number(m[1].replace(/,/g, ''))).filter(n => Number.isSafeInteger(n) && n > 0);
  // Foreign-currency amounts and estimated KRW are not KRW transaction amounts.
  const foreign = /해외|달러|유로|엔화|\d\s*엔|위안|(?<![A-Za-z])(?:USD|EUR|JPY|CNY|GBP|AUD|CAD|HKD)(?![A-Za-z])|[$€¥£]/i.test(text);
  const amount = !foreign && candidates.length === 1 ? candidates[0] : null;
  const match = text.match(/(?:^|\D)(20\d{2})[.\-/년]\s*(\d{1,2})[.\-/월]\s*(\d{1,2})(?:일|\b)/);
  let occurred_on: string | null = null;
  if (match) {
    const [year, month, day] = match.slice(1).map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    if (date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day) occurred_on = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }
  if (!occurred_on && receivedAt && !Number.isNaN(receivedAt.getTime())) {
    // "12.10 USD" 의 금액을 12월 10일로 읽지 않는다
    const dated = text.replace(FOREIGN_PATTERN, ' ');
    const short = dated.match(/(?:^|\D)(\d{1,2})[./-](\d{1,2})(?!\d)/) ?? dated.match(/(?:^|\D)(\d{1,2})월\s*(\d{1,2})일/);
    if (short) {
      const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: 'numeric' }).formatToParts(receivedAt);
      let year = Number(parts.find(p => p.type === 'year')?.value);
      const receivedMonth = Number(parts.find(p => p.type === 'month')?.value), month = Number(short[1]), day = Number(short[2]);
      if (receivedMonth === 1 && month === 12) year--;
      else if (receivedMonth === 12 && month === 1) year++;
      const date = new Date(Date.UTC(year, month - 1, day));
      if (date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day) occurred_on = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    } else if (live && !match && !/예정|예약|청구|거절|실패|부족/.test(text)) occurred_on = seoul(receivedAt)[0];
  }
  const tail = text.match(/\d[\d,]*\s*원\s+(?:20\d{2}[./-])?\d{1,2}[./-]\d{1,2}\s+\d{1,2}:\d{2}\s+([^\n]+)$/)?.[1]?.trim();
  const beforeAmount = text.match(/(?:승인|결제|사용)(?:취소)?[ \t]*\n([^\n]{2,60})\n[ \t]*[\d,]+\s*원/)?.[1]?.trim();
  const labeled = text.match(/(?:가맹점|사용처|거래처)명?[ \t]*[:：][ \t]*([^\n\r]{1,100})/)?.[1]?.trim();
  // 토스: "토스뱅크 체크카드 | 가게 이름 잔액 0원", "24,940원 결제 | 가게 이름 잔액 0원(토스뱅크 체크카드)"
  const afterCard = text.match(/(?:카드|결제)[ \t]*[|｜][ \t]*([^\n\r|｜]{1,100}?)[ \t]*(?=잔액|[\n\r]|$)/)?.[1]?.trim();
  // 은행: "입금 356원, 잔액 325,048원,결산이자. (주)은행이름"
  const afterBalance = text.match(/잔액[ \t]*[:：]?[ \t]*[\d,]+[ \t]*원[ \t]*,[ \t]*([^\n\r.,]{1,40}?)[ \t]*(?:\.|[\n\r]|$)/)?.[1]?.trim();
  // 우리은행: "[출금] 토스    홍길동      56,580원 1002-..."
  const afterKind = text.match(/\[(?:출금|입금)\][^\S\n]*([^\s][^\n]{0,60}?)[^\S\n]+[\d,]+[^\S\n]*원/)?.[1]
    .replace(/(?<!\S)[\d*-]{6,}(?!\S)/g, ' ').replace(/\s+/g, ' ').trim(); // 계좌번호는 이름이 아니다
  const bankName = afterKind && /[가-힣A-Za-z]/.test(afterKind) && !/금액/.test(afterKind) ? afterKind : undefined;
  const candidate = labeled || tail || beforeAmount || afterCard || afterBalance || bankName;
  const merchant = candidate && candidate.length <= 100 && !/잔액|누적|승인|취소|결제|출금|입금/.test(candidate) ? candidate : null;
  return { type, amount, occurred_on, merchant };
}
/** 알림 원문의 시간 "HH:mm". 없거나 서로 다른 시간이 여럿이면 null */
export function notificationTime(text: string): string | null {
  const times = new Set<string>();
  for (const [, half, h, minute] of text.matchAll(/(오전|오후)?\s*(?<![\d:])(\d{1,2}):([0-5]\d)(?::[0-5]\d)?(?![\d:])/g)) {
    let hour = Number(h);
    if (hour > 23) continue;
    if (half === '오후' && hour < 12) hour += 12;
    if (half === '오전' && hour === 12) hour = 0;
    times.add(`${String(hour).padStart(2, '0')}:${minute}`);
  }
  return times.size === 1 ? [...times][0] : null;
}
/** 원문의 시간. 원문에 시간이 없고 결제한 날 받은 알림이면 받은 시간 */
export function importTime(text: string, receivedAt: string | Date, occurredOn: string | null): string | null {
  const time = notificationTime(text);
  if (time || /\d{1,2}:\d{2}/.test(text)) return time;
  const [day, received] = seoul(new Date(receivedAt));
  return day === occurredOn ? received : null;
}
/** 대기 중인 알림의 가게, 날짜, 종류, 금액. 전에 못 읽은 알림도 지금 읽는 방법으로 다시 본다 */
export function readPending(item: { raw_text: string; received_at: string; source: string; merchant: string | null; occurred_on: string | null; type: TransactionType | null; amount: number | null }) {
  const again = parseNotification(item.raw_text, new Date(item.received_at), item.source !== 'manual');
  return { merchant: item.merchant ?? again.merchant, day: item.occurred_on ?? again.occurred_on, type: item.type ?? again.type, amount: item.amount ?? again.amount };
}
