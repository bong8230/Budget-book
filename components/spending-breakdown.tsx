"use client";

import { useSearchParams } from "next/navigation";
import { CategoryBars, type CategoryShare } from "./report-charts";

type Props = { categories: CategoryShare[]; payments: CategoryShare[]; total: number; hint?: string; emptyText: string };

const TABS = [
  { value: "categories", label: "카테고리" },
  { value: "payments", label: "결제수단" },
] as const;

/** 이번 달 지출을 카테고리별 또는 결제수단별로 나눠 본다 */
export function SpendingBreakdown({ categories, payments, total, hint, emptyText }: Props) {
  // 고른 탭을 주소에 남겨야 목록을 보고 뒤로 왔을 때 그 탭이 그대로 열린다
  const by: (typeof TABS)[number]["value"] = useSearchParams().get("by") === "payment" ? "payments" : "categories";
  function pick(next: typeof by) {
    const url = new URL(window.location.href);
    if (next === "payments") url.searchParams.set("by", "payment");
    else url.searchParams.delete("by");
    window.history.replaceState(null, "", url);
  }
  return (
    <section id="breakdown" aria-label="지출 나눠 보기" className="scroll-mt-[calc(1rem+env(safe-area-inset-top))] rounded-2xl border border-line bg-surface p-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-semibold">{by === "categories" ? "어디에 썼나" : "무엇으로 냈나"}</h2>
        <div role="radiogroup" aria-label="나눠 보는 기준" className="flex rounded-full border border-line p-0.5 text-sm">
          {TABS.map((t) => (
            <button
              key={t.value}
              type="button"
              role="radio"
              aria-checked={by === t.value}
              onClick={() => pick(t.value)}
              className={`rounded-full px-3 py-1.5 ${by === t.value ? "bg-accent font-semibold text-accent-ink" : "text-muted"}`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>
      {hint && <p className="mt-2 text-xs text-muted">{hint}</p>}
      <div className="mt-3">
        <CategoryBars
          label={by === "categories" ? "카테고리별 지출" : "결제수단별 지출"}
          data={by === "categories" ? categories : payments}
          total={total}
          emptyText={emptyText}
        />
      </div>
    </section>
  );
}
