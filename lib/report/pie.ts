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

/** 모서리가 둥근 고리 조각. corner 만큼 안쪽으로 그리고 같은 색 선을 두르면 모서리가 둥글어진다 */
export function ringPath(start: number, end: number, inner: number, outer: number, corner: number, gap: number): string {
  const middle = (start + end) / 2;
  const [near, far] = [inner + corner, outer - corner];
  const at = (radius: number, angle: number) => `${(radius * Math.cos(angle)).toFixed(2)},${(radius * Math.sin(angle)).toFixed(2)}`;
  // 아주 작은 조각은 가운데로 모아 뒤집히지 않게 한다
  const edges = (radius: number) => {
    const pad = (gap / 2 + corner) / radius;
    return [Math.min(middle, start + pad), Math.max(middle, end - pad)] as const;
  };
  const [a, b] = edges(far);
  const [c, d] = edges(near);
  const large = (from: number, to: number) => (to - from > Math.PI ? 1 : 0);
  return `M${at(far, a)}A${far},${far} 0 ${large(a, b)} 1 ${at(far, b)}L${at(near, d)}A${near},${near} 0 ${large(c, d)} 0 ${at(near, c)}Z`;
}
