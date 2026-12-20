import type { PaymentMethod, Rule, TransactionType } from '@/lib/db/types';
const normalize = (s: string) => s.normalize('NFKC').toLocaleLowerCase();
export function matchPaymentMethod(text: string, methods: PaymentMethod[]): PaymentMethod | null {
  const input = normalize(text);
  const active = methods.filter(m => !m.archived_at);
  const named = active.filter(m => {
    // "토스 체크카드" 는 "토스뱅크 체크카드" 에도 맞는다. 한 낱말 이름(이체, 현금)은 다른 뜻일 수 있어 뺀다
    const words = normalize(m.name).split(/\s+/).filter(Boolean);
    if (words.length < 2) return false;
    // 알림에는 "삼성 신용카드" 를 "삼성카드" 로만 적기도 한다
    const brand = words.length === 2 && /^(?:신용|체크)카드$/.test(words[1]) ? `${words[0]}카드` : null;
    return words.every(w => input.includes(w)) || (!!brand && input.includes(brand));
  });
  return active.find(m => m.keywords.some(k => k.trim() && input.includes(normalize(k.trim())))) ?? (named.length === 1 ? named[0] : null);
}
export function matchRule(text: string, merchant: string | null, rules: Rule[]): Rule | null {
  const input = normalize(`${text} ${merchant ?? ''}`);
  return [...rules].sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id)).find(r => r.keyword.trim() && input.includes(normalize(r.keyword.trim()))) ?? null;
}
export function classifyTransfer(text: string, type: TransactionType | null): TransactionType | null {
  return /카드대금|카드결제|결제대금|자동이체.*카드|내계좌|본인계좌/.test(text) ? 'transfer' : type;
}
/**
 * 자동 등록은 엄격하게: 가게 이름이 읽혔으면 규칙 키워드가 가게 이름에 있어야 하고
 * (다른 가게 알림 본문에만 있는 경우 제외), 못 읽었으면 알림 본문에 있어야 한다(앱 이름만 맞는 경우 제외).
 */
export function ruleCoversMerchant(rule: Rule, merchant: string | null, body: string): boolean {
  const keyword = normalize(rule.keyword.trim());
  if (!keyword) return false;
  return normalize(merchant?.trim() ? merchant : body).includes(keyword);
}
