import Link from "next/link";
import { detailUrl } from "@/lib/report/detail";
import { formatWon } from "./format";

/** 한 달 지출을 반복 결제와 그 외로 양분해 보여 준다. 누르면 그쪽 내역으로 간다 */
export function RecurringSplit({ month, fixed, rest }: { month: string; fixed: number; rest: number }) {
  const share = Math.round((fixed / (fixed + rest)) * 100);
  const halves = [
    { label: "반복 결제", amount: fixed, share, href: `/reports?month=${month}&by=recurring#breakdown`, color: "bg-chart-expense" },
    { label: "그 외 지출", amount: rest, share: 100 - share, href: detailUrl(month, "recurring", ""), color: "bg-chart-expense/35" },
  ];
  return (
    <section aria-label="반복 결제와 그 외 지출" className="tabular border-t border-line px-5 py-4">
      <div aria-hidden className="flex h-4 gap-0.5 overflow-hidden rounded-full">
        {halves.map((h) => h.amount > 0 && <div key={h.label} className={`${h.color} min-w-1`} style={{ flexGrow: h.amount, flexBasis: 0 }} />)}
      </div>
      <div className="mt-2 grid grid-cols-2 gap-3">
        {halves.map((h) => (
          <Link key={h.label} href={h.href} className="-mx-2 block rounded-xl px-2 py-1.5 active:bg-surface-2">
            <span className="flex items-center gap-1.5 text-sm text-muted">
              <i aria-hidden className={`inline-block size-2.5 rounded-sm ${h.color}`} />
              {h.label} {h.share}%
            </span>
            <span className="mt-0.5 block text-lg font-bold">
              {formatWon(h.amount)}
              <span aria-hidden className="ml-1.5 text-sm font-normal text-muted">›</span>
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}
