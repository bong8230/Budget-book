/**
 * 가계부의 "한 달". 시작일이 25일이면 "2026-12" 는 11월 25일 ~ 12월 24일이다.
 * 날짜가 더 많이 들어가는 달의 이름을 쓴다: 시작일이 2~15일이면 시작하는 달, 16~28일이면 끝나는 달.
 * DB 의 public.ledger_month() 와 같은 규칙이어야 한다 (예산·AI 한도).
 */
export const MAX_MONTH_START_DAY = 28;

export type Period = {
  from: string;
  /** 마지막 날 (포함) */
  to: string;
  /** 다음 달 첫날 (미포함) */
  end: string;
};

function shift(month: string, delta: number): string {
  const [y, m] = month.split("-").map(Number);
  const total = y * 12 + (m - 1) + delta;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, "0")}`;
}

/** 저장 전 컬럼이 없거나 잘못된 값이면 1일 */
export function normalizeStartDay(value: unknown): number {
  const day = Number(value);
  return Number.isInteger(day) && day >= 1 && day <= MAX_MONTH_START_DAY ? day : 1;
}

/** 그 날짜가 속한 달 ("2026-12") */
export function periodOf(isoDate: string, startDay = 1): string {
  const month = isoDate.slice(0, 7);
  const started = Number(isoDate.slice(8, 10)) >= startDay ? month : shift(month, -1);
  return startDay > 15 ? shift(started, 1) : started;
}

export function periodRange(month: string, startDay = 1): Period {
  const first = startDay > 15 ? shift(month, -1) : month;
  const day = String(startDay).padStart(2, "0");
  const end = `${shift(first, 1)}-${day}`;
  const last = new Date(`${end}T00:00:00Z`);
  last.setUTCDate(last.getUTCDate() - 1);
  return { from: `${first}-${day}`, to: last.toISOString().slice(0, 10), end };
}

/** "11월 25일 ~ 12월 24일" */
export function periodLabel({ from, to }: Pick<Period, "from" | "to">): string {
  const label = (d: string) => `${Number(d.slice(5, 7))}월 ${Number(d.slice(8))}일`;
  return `${label(from)} ~ ${label(to)}`;
}

const DAY_MS = 86_400_000;
const utc = (isoDate: string) => Date.parse(`${isoDate}T00:00:00Z`);

/** 그 달이 며칠째인지. left 는 오늘을 포함한 남은 날 수 */
export function periodProgress(today: string, month: string, startDay = 1): { elapsed: number; left: number; total: number } {
  const { from, end } = periodRange(month, startDay);
  const total = (utc(end) - utc(from)) / DAY_MS;
  const elapsed = Math.min(Math.max((utc(today) - utc(from)) / DAY_MS + 1, 0), total);
  return { elapsed, left: Math.min(total - elapsed + 1, total), total };
}

/** 그 달의 n번째 날. 달이 짧으면 마지막 날 */
export function nthDay(month: string, n: number, startDay = 1): string {
  const { from, to } = periodRange(month, startDay);
  const day = new Date(utc(from) + (n - 1) * DAY_MS).toISOString().slice(0, 10);
  return day < to ? day : to;
}
