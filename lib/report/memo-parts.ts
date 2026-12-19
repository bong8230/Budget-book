const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const PAYMENT = /(카드|은행|뱅크|페이|통장|현금)$/;
const SEP = " · ";
// 예전에 가져온 내역의 메모에 붙어 있던 분류. 새로 쓴 "교재 · 배송비" 같은 메모와 구분한다
const OLD_GROUP = /^(식비|주거생활비|교통비|건강관리비|유흥비|데이트|금융보험비)\//;
const OLD_LABEL = /^(생활비|보험비|OTT|교통|공과금|금융|선물|주거비|기타|아기|남편|아내|월급)$/;

type Entry = { title?: string | null; memo?: string | null; merchant?: string | null };

/**
 * 내역의 지출내역(title)과 메모. 예전에 가져온 메모에는 "20:15 · KB국민은행 · 식비/간식"처럼 시간, 결제수단, 옛 분류가 섞여 있어
 * 시간과 결제수단은 따로 꺼내고 목록에 보일 note 에서는 뺀다.
 */
export function entryParts({ title, memo, merchant }: Entry): { title: string; memo: string; note: string | null; time: string | null; payment: string | null } {
  let name = title?.trim() ?? "";
  let rest = memo?.trim() ?? "";
  if (title == null) {
    // 아직 나누지 않은 내역: 맨 앞이 이름이다
    const [first, ...others] = rest.split(SEP);
    name = first.trim();
    rest = others.join(SEP);
  }
  const parts = rest.split(SEP).map((s) => s.trim());
  const time = TIME.test(parts[0]) ? parts[0] : null; // 가져온 메모는 시간이 늘 맨 앞이다
  const payment = parts.length > 1 || /^(신용카드|체크카드|현금)$/.test(rest) ? (parts.find((s) => PAYMENT.test(s)) ?? null) : null;
  // 사람이 쓴 메모만 보여 준다
  const old = time !== null || OLD_GROUP.test(rest) || (parts.length > 1 && parts.every((s) => PAYMENT.test(s) || OLD_GROUP.test(s) || OLD_LABEL.test(s)));
  const shown = name || rest || merchant?.trim() || "";
  return { title: shown, memo: rest, note: rest && !old && rest !== shown ? rest : null, time, payment };
}

/** 가져온 메모 맨 앞의 시간을 떼어 낸다. "20:15 · KB국민은행" → "KB국민은행", "20:15" */
export function splitMemoTime(memo: string): { memo: string; time: string | null } {
  const [first, ...rest] = memo.split(SEP);
  return TIME.test(first.trim()) ? { memo: rest.join(SEP), time: first.trim() } : { memo, time: null };
}
