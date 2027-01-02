"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { formatWon } from "./format";
import { CategoryBars, RecurringGroups, type CategoryShare, type RecurringShare } from "./report-charts";

type Props = { categories: CategoryShare[]; payments: CategoryShare[]; recurring: RecurringShare[]; total: number; hint?: string; emptyText: string };

const TABS = [
  { value: "category", label: "카테고리", title: "어디에 썼나", list: "카테고리별 지출" },
  { value: "payment", label: "결제수단", title: "무엇으로 냈나", list: "결제수단별 지출" },
  { value: "recurring", label: "반복 결제", title: "반복해서 나간 돈", list: "반복 결제별 지출" },
] as const;

/** 이번 달 지출을 카테고리, 결제수단, 반복 결제별로 나눠 본다 */
export function SpendingBreakdown({ categories, payments, recurring, total, hint, emptyText }: Props) {
  // 고른 탭을 주소에 남겨야 목록을 보고 뒤로 왔을 때 그 탭이 그대로 열린다
  const by = useSearchParams().get("by");
  const tab = TABS.find((t) => t.value === by) ?? TABS[0];
  function pick(next: (typeof TABS)[number]["value"]) {
    const url = new URL(window.location.href);
    if (next === "category") url.searchParams.delete("by");
    else url.searchParams.set("by", next);
    window.history.replaceState(null, "", url);
  }
  const fixed = recurring.reduce((sum, r) => sum + r.amount, 0);
  const note = tab.value !== "recurring" ? hint : recurring.some((r) => r.change) ? "화살표 옆 숫자는 지난달보다 늘거나 준 금액이에요" : undefined;
  return (
    <section id="breakdown" aria-label="지출 나눠 보기" className="scroll-mt-[calc(1rem+env(safe-area-inset-top))] rounded-2xl border border-line bg-surface p-4">
      <h2 className="font-semibold">{tab.title}</h2>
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
      {note && <p className="mt-2 text-xs text-muted">{note}</p>}
      <div className="mt-3">
        {tab.value === "recurring" ? (
          <RecurringGroups data={recurring} total={total} emptyText="이 달에 나간 반복 결제가 없어요" />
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
