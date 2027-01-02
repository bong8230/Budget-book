"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { formatWon } from "./format";
import { PieChart } from "./pie-chart";
import { CategoryBars, RecurringGroups, recurringGroups, type CategoryShare, type RecurringShare } from "./report-charts";

type Props = { categories: CategoryShare[]; payments: CategoryShare[]; recurring: RecurringShare[]; total: number; hint?: string; /** 아직 오지 않은 달 */ upcoming: boolean; emptyText: string };

const TABS = [
  { value: "category", label: "카테고리", title: "어디에 썼나", next: "어디에 나가나", list: "카테고리별 지출" },
  { value: "payment", label: "결제수단", title: "무엇으로 냈나", next: "무엇으로 내나", list: "결제수단별 지출" },
  { value: "recurring", label: "반복 결제", title: "반복해서 나간 돈", next: "반복해서 나갈 돈", list: "반복 결제별 지출" },
] as const;

/** 이번 달 지출을 카테고리, 결제수단, 반복 결제별로 나눠 본다 */
export function SpendingBreakdown({ categories, payments, recurring, total, hint, upcoming, emptyText }: Props) {
  // 고른 탭을 주소에 남겨야 목록을 보고 뒤로 왔을 때 그 탭이 그대로 열린다
  const params = useSearchParams();
  const by = params.get("by");
  const tab = TABS.find((t) => t.value === by) ?? TABS[0];
  function remember(change: (query: URLSearchParams) => void) {
    const url = new URL(window.location.href);
    change(url.searchParams);
    window.history.replaceState(null, "", url);
  }
  const pick = (next: (typeof TABS)[number]["value"]) => remember((query) => (next === "category" ? query.delete("by") : query.set("by", next)));
  // 펼친 카테고리도 같은 이유로 주소에 남긴다
  const open = (names: string[]) =>
    remember((query) => {
      query.delete("open");
      names.forEach((name) => query.append("open", name));
    });
  const fixed = recurring.reduce((sum, r) => sum + r.amount, 0);
  const note = tab.value !== "recurring" ? hint : recurring.some((r) => r.change) && params.has("open") ? "화살표 옆 숫자는 지난달보다 늘거나 준 금액이에요" : undefined;
  return (
    <section id="breakdown" aria-label="지출 나눠 보기" className="scroll-mt-[calc(1rem+env(safe-area-inset-top))] rounded-2xl border border-line bg-surface p-4">
      <h2 className="font-semibold">{upcoming ? tab.next : tab.title}</h2>
      <div role="radiogroup" aria-label="나눠 보는 기준" className="mt-3 flex rounded-full border border-line p-0.5 text-sm">
        {TABS.map((t) => (
          <button
            key={t.value}
            type="button"
            role="radio"
            aria-checked={tab === t}
            onClick={() => pick(t.value)}
            className={`flex-1 whitespace-nowrap rounded-full py-1.5 ${tab === t ? "bg-accent font-semibold text-accent-ink" : "text-muted"}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tab.value === "recurring" && fixed > 0 && (
        <p className="tabular mt-3 text-[15px]">
          모두 <b>{formatWon(fixed)}</b>, 이 달 지출의 {Math.round((fixed / total) * 100)}%예요
        </p>
      )}
      <PieChart key={tab.value} label={tab.list} data={tab.value === "category" ? categories : tab.value === "payment" ? payments : recurringGroups(recurring)} />
      {note && <p className="mt-2 text-xs text-muted">{note}</p>}
      <div className="mt-3">
        {tab.value === "recurring" ? (
          <RecurringGroups opened={params.getAll("open")} onOpen={open} data={recurring} total={total} emptyText={`이 달에 ${upcoming ? "나갈" : "나간"} 반복 결제가 없어요`} />
        ) : (
          <CategoryBars label={tab.list} data={tab.value === "category" ? categories : payments} total={total} emptyText={emptyText} />
        )}
      </div>
      {tab.value === "recurring" && (
        <Link href="/recurring" className="mt-2 block text-sm text-accent">
          반복 결제 관리
        </Link>
      )}
    </section>
  );
}
