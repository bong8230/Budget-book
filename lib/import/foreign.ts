/** 외화 결제 알림: 금액을 읽고 원화로 어림한다. 실제 청구액은 카드사 환율에 따라 다르다 */
const CODES: Record<string, string> = { 달러: 'USD', $: 'USD', 유로: 'EUR', '€': 'EUR', 엔화: 'JPY', 엔: 'JPY', 위안: 'CNY', '£': 'GBP' };
const UNIT = 'USD|EUR|JPY|CNY|GBP|AUD|CAD|HKD|달러|유로|엔화|엔|위안|[$€£]';
const NUMBER = '\\d[\\d,]*(?:\\.\\d+)?';
export const FOREIGN_PATTERN = new RegExp(`(?<![\\d.,])(${NUMBER})\\s*(${UNIT})(?![A-Za-z])|(?<![A-Za-z])(${UNIT})\\s*(${NUMBER})`, 'gi');

export type ForeignAmount = { amount: number; currency: string };

/** "22 USD", "USD 20.00", "$10". 잔액과 한도는 빼고, 금액이 여럿이면 null */
export function foreignAmount(text: string): ForeignAmount | null {
  const found = new Map<string, ForeignAmount>();
  for (const m of text.matchAll(FOREIGN_PATTERN)) {
    if (/(?:잔액|누적|한도)[가-힣]{0,6}\s*[:：]?\s*$/.test(text.slice(Math.max(0, m.index - 20), m.index))) continue;
    const amount = Number((m[1] ?? m[4]).replaceAll(',', ''));
    const unit = (m[2] ?? m[3]).toUpperCase();
    const currency = CODES[unit] ?? unit;
    if (amount > 0) found.set(`${amount} ${currency}`, { amount, currency });
  }
  return found.size === 1 ? [...found.values()][0] : null;
}

export const foreignLabel = ({ amount, currency }: ForeignAmount) => `${amount.toLocaleString('ko-KR', { maximumFractionDigits: 2 })} ${currency}`;

/** 그날 환율(유럽중앙은행 고시)로 바꾼 원화. 환율을 못 받으면 null. 보내는 것은 통화와 날짜뿐이다 */
export async function estimateWon({ amount, currency }: ForeignAmount, day: string): Promise<number | null> {
  try {
    const res = await fetch(`https://api.frankfurter.dev/v1/${day}?base=${currency}&symbols=KRW`, {
      next: { revalidate: 86_400 },
      signal: AbortSignal.timeout(3000),
    });
    const rate = res.ok ? Number((await res.json())?.rates?.KRW) : NaN;
    const won = Math.round(amount * rate);
    return Number.isSafeInteger(won) && won > 0 ? won : null;
  } catch {
    return null;
  }
}
