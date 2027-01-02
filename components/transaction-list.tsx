import Link from "next/link";
import { formatSigned } from "./format";
import { SwipeRow } from "./swipe-row";

export type TransactionRow = {
  /** 총 횟수가 정해진 반복 결제의 회차 */
  round?: { round: number; total: number };
  id: string;
  type: "income" | "expense" | "transfer";
  amount: number;
  occurredOn: string;
  /** "HH:mm". 모르면 null */
  time: string | null;
  /** 지출내역. 없으면 메모나 가게 이름 */
  title: string;
  /** 목록에 같이 보여 줄 메모 */
  note: string | null;
  /** 가져온 메모에 적힌 결제수단 */
  payment: string | null;
  categoryName: string | null;
  authorName: string;
  paymentMethodName?: string | null;
  fromImport?: boolean;
};

const weekday = new Intl.DateTimeFormat("ko-KR", { weekday: "short", timeZone: "UTC" });

/** 최근 내역. 왼쪽 날짜는 그날 첫 줄에만 적는다 */
export function TransactionList({ items, emptyText = "아직 내역이 없어요" }: { items: TransactionRow[]; emptyText?: string }) {
  if (items.length === 0) {
    return <p className="rounded-2xl border border-line bg-surface p-8 text-center text-sm text-muted">{emptyText}</p>;
  }
  return (
    <ul className="overflow-hidden rounded-2xl border border-line bg-surface">
      {items.map((r, i) => {
        const newDay = items[i - 1]?.occurredOn !== r.occurredOn;
        const [, month, day] = r.occurredOn.split("-").map(Number);
        const category = r.categoryName ?? (r.type === "transfer" ? "이체" : "미분류");
        return (
          <li key={r.id} className={newDay && i > 0 ? "border-t border-line" : ""}>
            <SwipeRow id={r.id}>
            <Link href={`/transactions/${r.id}`} className="flex items-stretch gap-3 pl-4 active:bg-surface-2">
              <span className="tabular w-8 shrink-0 pt-3 text-center">
                <span className={newDay ? "" : "sr-only"}>
                  <span className="sr-only">{month}월 </span>
                  <span className="block text-lg leading-5 font-bold">
                    {day}
                    <span className="sr-only">일</span>
                  </span>
                  <span className="block text-xs text-muted">{weekday.format(new Date(`${r.occurredOn}T00:00:00Z`))}</span>
                </span>
              </span>
              <span className={`flex min-w-0 flex-1 items-center gap-3 py-3 pr-4 ${!newDay ? "border-t border-line" : ""}`}>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px]">
                    {r.title || r.categoryName || "내역"}
                    {r.note && <span className="ml-1.5 text-xs text-muted">{r.note}</span>}
                  </span>
                  <span className="block truncate text-xs text-muted">
                    {category}
                    {r.paymentMethodName ? ` · ${r.paymentMethodName}` : ""} · {r.authorName}
                    {r.fromImport ? " · 자동" : ""}
                  </span>
                </span>
                <span className={`tabular shrink-0 font-semibold ${r.type === "income" ? "text-income" : r.type === "expense" ? "text-ink" : "text-muted"}`}>
                  {formatSigned(r.amount, r.type)}
                </span>
              </span>
            </Link>
            </SwipeRow>
          </li>
        );
      })}
    </ul>
  );
}
