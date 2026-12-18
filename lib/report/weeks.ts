import { periodRange } from "@/lib/period";

export type MonthWeek = {
  /** 일요일부터 7칸. 다른 달 날짜는 null */
  days: (string | null)[];
  /** 그 주 지출 (보고 있는 달의 날짜만) */
  spent: number;
  /** 달 시작일부터 그 주까지의 지출 */
  cumulative: number;
};

/** 달력의 주별 칸과 지출 합계. month: "2026-12", expenseByDay: 날짜별 지출, startDay: 달 시작일 */
export function monthWeeks(month: string, expenseByDay: ReadonlyMap<string, number>, startDay = 1): MonthWeek[] {
  const { from, end } = periodRange(month, startDay);
  const date = new Date(`${from}T00:00:00Z`);
  const cells: (string | null)[] = Array(date.getUTCDay()).fill(null);
  for (let day = from; day < end; day = date.toISOString().slice(0, 10)) {
    cells.push(day);
    date.setUTCDate(date.getUTCDate() + 1);
  }
  while (cells.length % 7) cells.push(null);

  const weeks: MonthWeek[] = [];
  let cumulative = 0;
  for (let i = 0; i < cells.length; i += 7) {
    const days = cells.slice(i, i + 7);
    const spent = days.reduce((sum, day) => sum + ((day && expenseByDay.get(day)) || 0), 0);
    cumulative += spent;
    weeks.push({ days, spent, cumulative });
  }
  return weeks;
}
