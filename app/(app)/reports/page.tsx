import { getAppContext } from "@/app/_lib/context";
import { listCategories, listTransactionsRange } from "@/lib/db/queries";
import { nthDay, periodProgress } from "@/lib/period";
import { categoryChange, monthlyTotals } from "@/lib/report";
import type { Transaction } from "@/lib/db/types";
import { CategoryBars, MonthlyBars } from "@/components/report-charts";
import { MonthSwitcher } from "@/components/month-switcher";
import { currentMonth, formatWon, monthLabel, shiftMonth, todayIso } from "@/components/format";

export const metadata = { title: "리포트 · 우리집 가계부" };

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const { month: asked } = await searchParams;
  const { db, ledger, startDay } = await getAppContext();
  const thisMonth = currentMonth(startDay);
  const month = asked && /^\d{4}-(0[1-9]|1[0-2])$/.test(asked) && asked < thisMonth ? asked : thisMonth;
  const ongoing = month === thisMonth;
  const months = Array.from({ length: 6 }, (_, i) => shiftMonth(month, i - 5));
  const previous = months[4];

  const [{ data: txs }, { data: categories }] = await Promise.all([
    listTransactionsRange(db, ledger.id, months[0], month, startDay),
    listCategories(db, ledger.id),
  ]);
  const rows = ((txs ?? []) as Transaction[]).map((t) => ({ ...t, amount: Number(t.amount) }));
  const names = new Map((categories ?? []).map((c) => [c.id, c.name]));

  const totals = monthlyTotals(rows, months, startDay);
  const { income, expense } = totals[5];

  // 아직 끝나지 않은 달은 지난달 전체가 아니라 같은 날짜까지와 비교한다
  const today = todayIso();
  const cutoff = ongoing ? nthDay(previous, periodProgress(today, month, startDay).elapsed, startDay) : null;
  const comparable = cutoff
    ? rows.filter((r) => r.occurred_on <= cutoff || (r.occurred_on > nthDay(previous, 31, startDay) && r.occurred_on <= today))
    : rows;
  const [before, now] = monthlyTotals(comparable, [previous, month], startDay);
  const diff = now.expense - before.expense;
  const versus = ongoing ? "지난달 이맘때보다" : "지난달보다";

  const changes = new Map(categoryChange(comparable, month, previous, startDay).map((c) => [c.categoryId, c.change]));
  const breakdown = categoryChange(rows, month, previous, startDay)
    .filter((c) => c.amount > 0)
    .sort((a, b) => b.amount - a.amount)
    .map((c) => ({
      name: (c.categoryId && names.get(c.categoryId)) || "미분류",
      amount: c.amount,
      change: before.expense > 0 ? (changes.get(c.categoryId) ?? 0) : null,
    }));

  const past = totals.slice(0, 5).filter((t) => t.expense > 0);
  const average = past.length ? Math.round(past.reduce((s, t) => s + t.expense, 0) / past.length) : null;

  return (
    <div className="space-y-4">
      <MonthSwitcher month={month} startDay={startDay} basePath="/reports" last={thisMonth} />

      <section aria-label="지출 요약" className="overflow-hidden rounded-2xl border border-line bg-surface">
        <div className="p-5">
          <p className="text-sm text-muted">{Number(month.slice(5))}월에 쓴 돈</p>
          <p className="tabular mt-1 text-4xl font-bold tracking-tight">{formatWon(expense)}</p>
          {before.expense > 0 && (
            <p className="tabular mt-2 text-[15px]">
              {diff === 0 ? (
                `${versus.replace("보다", "와")} 똑같이 썼어요`
              ) : (
                <>
                  {versus} <b className={diff > 0 ? "text-expense" : "text-income"}>{formatWon(Math.abs(diff))}</b> {diff > 0 ? "더" : "덜"} 썼어요
                </>
              )}
            </p>
          )}
        </div>
        <dl className="tabular divide-y divide-line border-t border-line text-sm">
          <div className="flex justify-between px-5 py-2.5">
            <dt className="text-muted">수입</dt>
            <dd className="font-semibold text-income">{formatWon(income)}</dd>
          </div>
          <div className="flex justify-between px-5 py-2.5">
            <dt className="text-muted">수입에서 지출을 뺀 돈</dt>
            <dd className={`font-semibold ${income < expense ? "text-expense" : ""}`}>
              {income < expense ? "-" : ""}
              {formatWon(Math.abs(income - expense))}
            </dd>
          </div>
          {average !== null && (
            <div className="flex justify-between px-5 py-2.5">
              <dt className="text-muted">앞선 {past.length}개월 평균 지출</dt>
              <dd className="font-semibold">{formatWon(average)}</dd>
            </div>
          )}
        </dl>
      </section>

      <section className="rounded-2xl border border-line bg-surface p-4">
        <h2 className="font-semibold">어디에 썼나</h2>
        {before.expense > 0 && breakdown.length > 0 && <p className="mt-0.5 text-xs text-muted">오른쪽 아래 숫자는 {versus} 늘거나 준 금액이에요</p>}
        <div className="mt-3">
          <CategoryBars data={breakdown} total={expense} emptyText={`${monthLabel(month)} 지출이 없어요`} />
        </div>
      </section>

      <section className="rounded-2xl border border-line bg-surface p-4">
        <h2 className="mb-3 font-semibold">월별 수입·지출</h2>
        <MonthlyBars key={month} data={totals} />
      </section>
    </div>
  );
}
