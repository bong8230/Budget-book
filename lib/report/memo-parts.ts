const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const PAYMENT = /(카드|은행|뱅크|페이|통장|현금)$/;

/** "신한카드 · 20:15 · KB국민은행" → 이름, 시간, 결제수단. 가져온 메모에는 옛 분류("생활비", "식비/간식")도 섞여 있어 카드·은행·페이·현금만 결제수단으로 본다 */
export function memoParts(memo: string): { name: string; time: string | null; payment: string | null } {
  const [name, ...rest] = memo.split(" · ").map((s) => s.trim());
  return {
    name,
    time: rest.find((s) => TIME.test(s)) ?? null,
    payment: rest.find((s) => PAYMENT.test(s)) ?? null,
  };
}

/** 메모 안의 시간을 떼어 낸다. "신한카드 · 20:15 · KB국민은행" → "신한카드 · KB국민은행", "20:15" */
export function splitMemoTime(memo: string): { memo: string; time: string | null } {
  const { time } = memoParts(memo);
  if (!time) return { memo, time: null };
  const parts = memo.split(" · ");
  parts.splice(parts.findIndex((s, i) => i > 0 && s.trim() === time), 1);
  return { memo: parts.join(" · "), time };
}
