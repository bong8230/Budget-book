import Link from "next/link";
import { formatWon, todayIso } from "./format";
import { ScrollToDay } from "./scroll-to-day";
import { SwipeRow } from "./swipe-row";
import type { TransactionRow } from "./transaction-list";

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];

/** "2026-12-14" → "12.14 (월)" */
function dateLabel(day: string, year: string): string {
  const date = day.startsWith(year + "-") ? day.slice(5) : day;
  return `${date.replaceAll("-", ".")} (${WEEKDAYS[new Date(`${day}T00:00:00Z`).getUTCDay()]})`;
}

/** 한 달 목록: 날짜마다 합계를 보여 주고 openDay 만 펼친다. 나머지는 누르면 펼쳐진다 */
export function TransactionTable({ items, openDay, openAll = false, scroll = false, comments }: { items: TransactionRow[]; comments?: Map<string, number>; openDay?: string | null; openAll?: boolean; scroll?: boolean }) {
  const today = todayIso();
  const year = today.slice(0, 4);
  const days = new Map<string, TransactionRow[]>();
  if (openDay) days.set(openDay, []); // 내역이 없는 날을 골라도 자리를 보여 준다
  for (const item of items) {
    const group = days.get(item.occurredOn);
    if (group) group.push(item);
    else days.set(item.occurredOn, [item]);
  }
  if (days.size === 0) {
    return <p className="rounded-2xl border border-line bg-surface p-8 text-center text-sm text-muted">이 달에는 내역이 없어요</p>;
  }

  return (
    <div className="-mx-2">
      {scroll && openDay && <ScrollToDay day={openDay} />}
      {[...days]
        .sort(([a], [b]) => b.localeCompare(a))
        .map(([day, rows]) => {
          const total = (type: TransactionRow["type"]) => rows.reduce((sum, r) => sum + (r.type === type ? r.amount : 0), 0);
          const [income, expense] = [total("income"), total("expense")];
          // 늦은 시간이 위로. 시간을 모르는 내역은 아래에 둔다
          const sorted = rows.toSorted((a, b) => (b.time ?? "").localeCompare(a.time ?? ""));
          return (
            // 키에 openDay 를 넣어 다른 날짜를 고르고 들어오면 펼친 상태를 새로 정한다
            <details key={`${day}-${openAll || day === openDay}`} id={`day-${day}`} open={openAll || day === openDay} className="group scroll-mt-16 border-b border-line">
              <summary className="tabular flex min-h-12 list-none items-center justify-between gap-3 pr-2 [&::-webkit-details-marker]:hidden">
                <span className="rounded-full bg-surface-2 px-3.5 py-1 text-sm group-open:font-semibold">{dateLabel(day, year)}</span>
                <span className="flex items-center gap-3 text-[15px] group-open:font-semibold">
                  {income > 0 && <span className="text-income">+{formatWon(income)}</span>}
                  {expense > 0 && <span>{formatWon(expense)}</span>}
                  <span aria-hidden className="text-muted transition-transform group-open:rotate-90">
                    ›
                  </span>
                </span>
              </summary>
              <ul className="divide-y divide-line border-t border-line">
                {sorted.map((r) => (
                  <li key={r.id}>
                    <SwipeRow id={r.id}>
                    <Link
                      href={`/transactions/${r.id}`}
                      className="tabular grid min-h-14 grid-cols-[2.75rem_minmax(0,1fr)_auto] items-center gap-x-2 px-2 py-2 text-[15px] active:bg-surface-2"
                    >
                      {/* 칸의 자리는 늘 같다: 시간, 이름(아래에 카테고리와 결제수단), 금액 */}
                      <span className="text-sm text-muted">{r.time}</span>
                      <span className="min-w-0">
                        <span className="flex items-baseline gap-1.5">
                          {day > today && <span className="shrink-0 text-xs font-semibold text-muted">예정</span>}
                          <span className="truncate">{r.title || "내역"}{r.note && <span className="ml-1.5 text-xs text-muted">{r.note}</span>}</span>
                          {r.round && <span className="shrink-0 text-xs text-muted">{r.round.total}회 중 {r.round.round}회차</span>}
                        </span>
                        <span className="block truncate text-xs text-muted">
                          {[r.categoryName ?? (r.type === "transfer" ? "이체" : "미분류"), r.paymentMethodName ?? r.payment].filter(Boolean).join(" · ")}
                          {comments?.has(r.id) && <span className="ml-1.5 font-semibold text-accent">댓글 {comments.get(r.id)}</span>}
                        </span>
                      </span>
                      <span className={r.type === "income" ? "text-income" : r.type === "transfer" ? "text-muted" : ""}>
                        {r.type === "income" ? "+" : ""}
                        {formatWon(r.amount)}
                      </span>
                    </Link>
                    </SwipeRow>
                  </li>
                ))}
                <li className="flex items-center justify-between px-2 text-sm">
                  <span className="text-muted">{rows.length === 0 ? "이 날은 내역이 없어요" : ""}</span>
                  <Link href={`/transactions/new?date=${day}`} className="py-3 font-semibold text-accent">
                    + 이 날 추가
                  </Link>
                </li>
              </ul>
            </details>
          );
        })}
    </div>
  );
}
