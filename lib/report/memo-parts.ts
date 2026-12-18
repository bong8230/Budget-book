const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** "신한카드 · 20:15 · KB국민은행" → 이름, 시간, 나머지 마지막 칸(결제수단). 직접 쓴 메모는 이름만 나온다 */
export function memoParts(memo: string): { name: string; time: string | null; detail: string | null } {
  const [name, ...rest] = memo.split(" · ").map((s) => s.trim());
  return {
    name,
    time: rest.find((s) => TIME.test(s)) ?? null,
    detail: rest.filter((s) => s && !TIME.test(s)).at(-1) ?? null,
  };
}
