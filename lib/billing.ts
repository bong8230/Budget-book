const iso = (y: number, m: number, d: number) => new Date(Date.UTC(y, m, d)).toISOString().slice(0, 10);

/** m 은 0부터. 그 달에 없는 날(31일 등)은 말일로 본다 */
function dayIn(y: number, m: number, day: number): string {
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return iso(y, m, Math.min(day, last));
}

export type Billing = {
  /** 통장에서 나가는 날 */
  payOn: string;
  /** 이용 기간 (양 끝 포함) */
  from: string;
  to: string;
  /** 아직 이용 기간이 끝나지 않아 금액이 더 늘 수 있다 */
  open: boolean;
};

function billingFor(y: number, m: number, billingDay: number, cutoffDay: number, today: string): Billing {
  const payOn = dayIn(y, m, billingDay);
  // 이용 기간은 결제일 바로 앞의 마감일에 끝난다. 짧은 달에 날짜가 겹쳐도 달라지지 않게 정한 숫자로 비교한다
  const month = cutoffDay < billingDay ? m : m - 1;
  const to = dayIn(y, month, cutoffDay);
  const before = new Date(`${dayIn(y, month - 1, cutoffDay)}T00:00:00Z`);
  before.setUTCDate(before.getUTCDate() + 1);
  return { payOn, from: before.toISOString().slice(0, 10), to, open: today <= to };
}

/** 다가오는 결제. 다음 결제의 이용 기간이 이미 끝났으면 지금 쓰고 있는 그다음 결제도 함께 준다 */
export function upcomingBillings(today: string, billingDay: number, cutoffDay: number): Billing[] {
  const [y, month] = today.split("-").map(Number);
  let m = month - 1;
  if (dayIn(y, m, billingDay) < today) m += 1;
  const result = [billingFor(y, m, billingDay, cutoffDay, today)];
  while (!result[result.length - 1].open) result.push(billingFor(y, ++m, billingDay, cutoffDay, today));
  return result;
}

type Spent = { type: string; amount: number; occurred_on: string; payment_method_id: string | null };

export function billedAmount(rows: Spent[], methodId: string, billing: Billing): number {
  return rows
    .filter((r) => r.type === "expense" && r.payment_method_id === methodId && r.occurred_on >= billing.from && r.occurred_on <= billing.to)
    .reduce((sum, r) => sum + Number(r.amount), 0);
}
