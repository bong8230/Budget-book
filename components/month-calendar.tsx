import Link from "next/link";
import { monthWeeks } from "@/lib/report/weeks";
import type { TransactionRow } from "./transaction-list";

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];

/** 좁은 칸에 들어가도록 줄인 금액: 8,500 / 1.2만 / 120만 */
export function compactWon(amount: number): string {
  if (amount < 10_000) return amount.toLocaleString("ko-KR");
  const man = amount / 10_000;
  if (man < 100) return `${Math.floor(man * 10) / 10}만`;
  return `${Math.floor(man).toLocaleString("ko-KR")}만`;
}

/** 날짜별 수입·지출 합계 (이체는 제외) */
export function dailyTotals(items: TransactionRow[]) {
  const map = new Map<string, { income: number; expense: number; count: number }>();
  for (const r of items) {
    const d = map.get(r.occurredOn) ?? { income: 0, expense: 0, count: 0 };
    if (r.type === "income") d.income += r.amount;
    if (r.type === "expense") d.expense += r.amount;
    d.count += 1;
    map.set(r.occurredOn, d);
  }
  return map;
}

export function MonthCalendar({
  month,
  items,
  today,
  hrefFor,
  startDay = 1,
}: {
  month: string;
  items: TransactionRow[];
  today: string;
  hrefFor: (day: string) => string;
  startDay?: number;
}) {
  const totals = dailyTotals(items);
  const weeks = monthWeeks(month, new Map([...totals].map(([day, t]) => [day, t.expense])), startDay);
  const firstOfPeriod = weeks[0].days.find((d) => d !== null);
  const columns = "grid grid-cols-[3.25rem_repeat(7,minmax(0,1fr))] divide-x divide-line";

  return (
    <section className="overflow-hidden rounded-2xl border border-line bg-surface" aria-label="달력">
      <div className={`${columns} text-center text-xs text-muted`}>
        <span aria-hidden className="bg-surface-2" />
        {WEEKDAYS.map((w, i) => (
          <span key={w} className={`py-1.5 ${i === 0 ? "text-expense" : ""}`}>
            {w}
          </span>
        ))}
      </div>
      {weeks.map((week, w) => {
        const firstDay = week.days.find((d) => d !== null)!;
        // 아직 오지 않은 주는 비워 둔다
        const showTotal = week.spent > 0 || firstDay <= today;
        return (
          <div key={firstDay} className={`${columns} border-t border-line`}>
            <div className="tabular flex min-w-0 flex-col items-center justify-center bg-surface-2 px-0.5 text-center leading-tight">
              {showTotal && (
                <>
                  <span className="sr-only">
                    {w + 1}번째 주 지출 {week.spent}원, 이번 달 누적 {week.cumulative}원
                  </span>
                  <span aria-hidden className="w-full truncate text-[11px] font-semibold">
                    {compactWon(week.spent)}
                  </span>
                  <span aria-hidden className="mt-1 text-[9px] text-muted">
                    누적
                  </span>
                  <span aria-hidden className="w-full truncate text-[10px] text-muted">
                    {compactWon(week.cumulative)}
                  </span>
                </>
              )}
            </div>
            {week.days.map((day, i) => {
              if (!day) return <span key={`blank-${i}`} aria-hidden />;
              const t = totals.get(day);
              const d = Number(day.slice(8));
              const isToday = day === today;
              // 두 달에 걸치면 달이 바뀌는 칸에 월을 함께 적는다
              const m = Number(day.slice(5, 7));
              const showMonth = startDay > 1 && (d === 1 || day === firstOfPeriod);
              const label = `${startDay > 1 ? `${m}월 ` : ""}${d}일${t ? `, 수입 ${t.income}원, 지출 ${t.expense}원` : ", 내역 없음"}`;
              return (
                <Link
                  key={day}
                  href={hrefFor(day)}
                  aria-label={label}
                  aria-current={isToday ? "date" : undefined}
                  className={`tabular flex min-h-15 min-w-0 flex-col items-center px-0.5 pt-1 pb-1 text-center leading-tight active:bg-surface-2`}
                >
                  <span
                    className={`grid size-6 place-items-center rounded-full whitespace-nowrap ${showMonth ? "text-[11px] font-semibold" : "text-[13px]"} ${
                      isToday ? "bg-accent font-semibold text-accent-ink" : ""
                    } ${!isToday && i === 0 ? "text-expense" : ""}`}
                  >
                    {showMonth ? `${m}/${d}` : d}
                  </span>
                  {t && t.income > 0 && (
                    <span className={`w-full truncate text-[10px] text-income`}>+{compactWon(t.income)}</span>
                  )}
                  {t && t.expense > 0 && <span className="w-full truncate text-[10px]">-{compactWon(t.expense)}</span>}
                </Link>
              );
            })}
          </div>
        );
      })}
    </section>
  );
}
