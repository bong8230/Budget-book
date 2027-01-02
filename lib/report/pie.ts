export type Slice = { name: string; amount: number; /** CSS 색 */ color: string; start: number; end: number };

const SLOTS = 5;
/** 큰 것부터 몇 번째인지에 따른 색. 목록의 색 표시와 원형 그래프가 함께 쓴다 */
export const pieColor = (index: number) => (index < SLOTS ? `var(--pie-${index + 1})` : "var(--pie-rest)");

/** 큰 순서로 정렬된 금액을 12시 방향부터 시계 방향으로 나눈다. 여섯 번째부터는 기타로 묶는다 */
export function pieSlices(data: { name: string; amount: number }[]): Slice[] {
  const rest = data.slice(SLOTS);
  const parts = [...data.slice(0, SLOTS), ...(rest.length ? [{ name: rest.length === 1 ? rest[0].name : `기타 ${rest.length}개`, amount: rest.reduce((sum, r) => sum + r.amount, 0) }] : [])];
  const total = parts.reduce((sum, p) => sum + p.amount, 0);
  let angle = -Math.PI / 2;
  return parts.map((p, i) => {
    const start = angle;
    angle += (p.amount / total) * 2 * Math.PI;
    return { name: p.name, amount: p.amount, color: pieColor(i), start, end: angle };
  });
}

/** 조각의 옆면 중 앞에서 보이는 구간 (각도 0~π 가 앞쪽) */
export function visibleSide(start: number, end: number): [number, number][] {
  return [-2, 0, 2].flatMap((turn) => {
    const from = Math.max(start, turn * Math.PI);
    const to = Math.min(end, (turn + 1) * Math.PI);
    return to - from > 1e-6 ? [[from, to] as [number, number]] : [];
  });
}
