"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { formatWon } from "./format";
import { PieChart } from "./pie-chart";
import { CategoryBars, RecurringGroups, recurringGroups, type CategoryShare, type RecurringShare } from "./report-charts";

type Props = {
  /** 일반 지출 (반복 결제를 뺀 것) */
  categories: CategoryShare[];
  payments: CategoryShare[];
  general: number;
  /** 일반 지출 내역 전부를 보는 주소 */
  allHref: string;
  recurring: RecurringShare[];
  hint?: string;
  /** 아직 오지 않은 달 */
  upcoming: boolean;
  emptyText: string;
};
type By = "category" | "payment" | "recurring";

/** 이번 달 지출을 일반 지출과 반복 결제로 갈라, 각각 무엇에 썼는지 나눠 본다 */
export function SpendingBreakdown({ categories, payments, general, allHref, recurring, hint, upcoming, emptyText }: Props) {
  // 고른 것을 주소에 남겨야 목록을 보고 뒤로 왔을 때 그대로 열린다
  const params = useSearchParams();
  const asked = params.get("by");
  // 고르지 않았으면 일반 지출부터. 반복 결제만 있는 달(다음 달 등)은 반복 결제를 연다
  const by: By = asked === "payment" || asked === "recurring" || asked === "category" ? asked : categories.length === 0 && recurring.length > 0 ? "recurring" : "category";
  const repeating = by === "recurring";
  function remember(change: (query: URLSearchParams) => void) {
    const url = new URL(window.location.href);
    change(url.searchParams);
    window.history.replaceState(null, "", url);
  }
  const pick = (next: By) => remember((query) => query.set("by", next));
  // 펼친 카테고리도 같은 이유로 주소에 남긴다
  const open = (names: string[]) =>
    remember((query) => {
      query.delete("open");
      names.forEach((name) => query.append("open", name));
    });
  const fixed = recurring.reduce((sum, r) => sum + r.amount, 0);
  const total = repeating ? fixed : general;
  const label = repeating ? "반복 결제별 지출" : by === "payment" ? "결제수단별 지출" : "카테고리별 지출";
  const shares = by === "payment" ? payments : categories;
  const note = !repeating ? hint : recurring.some((r) => r.change) && params.has("open") ? "화살표 옆 숫자는 지난달보다 늘거나 준 금액이에요" : undefined;
  return (
    <section id="breakdown" aria-label="지출 나눠 보기" className="scroll-mt-[calc(1rem+env(safe-area-inset-top))] rounded-2xl border border-line bg-surface p-4">
      <Choice
        label="지출 종류"
        value={repeating ? "recurring" : "category"}
        options={[
          ["category", "일반 지출"],
          ["recurring", "반복 결제"],
        ]}
        onPick={pick}
      />
      <div className="mt-4 flex items-end justify-between gap-3">
        <h2>
          <span className="block text-sm text-muted">{repeating ? `반복해서 ${upcoming ? "나갈" : "나간"} 돈` : "반복 결제를 뺀 지출"}</span>
          <span className="tabular block text-2xl font-bold tracking-tight">{formatWon(total)}</span>
        </h2>
        {repeating ? (
          <Link href="/recurring" className="shrink-0 py-1 text-sm text-accent">
            반복 결제 관리
          </Link>
        ) : (
          general > 0 && (
            <Link href={allHref} className="shrink-0 py-1 text-sm text-accent">
              내역 모두 보기
            </Link>
          )
        )}
      </div>
      {!repeating && general > 0 && (
        <div className="mt-3 w-48">
          <Choice
            label="나눠 보는 기준"
            value={by}
            options={[
              ["category", "카테고리"],
              ["payment", "결제수단"],
            ]}
            onPick={pick}
            quiet
          />
        </div>
      )}
      <PieChart key={by} label={label} data={repeating ? recurringGroups(recurring) : shares} />
      {note && total > 0 && <p className="mt-2 text-xs text-muted">{note}</p>}
      <div className="mt-3">
        {repeating ? (
          <RecurringGroups opened={params.getAll("open")} onOpen={open} data={recurring} total={total} emptyText={`이 달에 ${upcoming ? "나갈" : "나간"} 반복 결제가 없어요`} />
        ) : (
          <CategoryBars label={label} data={shares} total={total} emptyText={emptyText} />
        )}
      </div>
    </section>
  );
}

/** quiet: 바깥 선택보다 눈에 덜 띄는 모양 */
function Choice({ label, value, options, onPick, quiet = false }: { label: string; value: By; options: [By, string][]; onPick: (next: By) => void; quiet?: boolean }) {
  return (
    <div role="radiogroup" aria-label={label} className={`flex rounded-full text-sm ${quiet ? "bg-surface-2 p-0.5" : "border border-line p-0.5"}`}>
      {options.map(([key, name]) => (
        <button
          key={key}
          type="button"
          role="radio"
          aria-checked={value === key}
          onClick={() => onPick(key)}
          className={`flex-1 whitespace-nowrap rounded-full py-1.5 ${value === key ? (quiet ? "bg-surface font-semibold" : "bg-accent font-semibold text-accent-ink") : "text-muted"}`}
        >
          {name}
        </button>
      ))}
    </div>
  );
}
