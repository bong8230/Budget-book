import { getAppContext } from "@/app/_lib/context";
import { lastTransactionDate, listCategories, listPaymentMethods, listRecurring, listTransactionsRange } from "@/lib/db/queries";
import { nthDay, periodOf, periodProgress } from "@/lib/period";
import { categoryChange, monthlyTotals } from "@/lib/report";
import { detailKey, detailUrl, type DetailBy } from "@/lib/report/detail";
import type { RecurringItem, Transaction } from "@/lib/db/types";
import { recurringOf } from "@/lib/recurring";
import { roundOf } from "@/lib/recurring/remaining";
import { MonthlyBars } from "@/components/report-charts";
import { RecurringSplit } from "@/components/recurring-split";
import { SpendingBreakdown } from "@/components/spending-breakdown";
import { MonthSwipe } from "@/components/month-swipe";
import { ReportMonthSwitcher } from "@/components/report-month-switcher";
import { currentMonth, formatWon, monthLabel, shiftMonth, todayIso } from "@/components/format";

export const metadata = { title: "리포트 · 우리집 가계부" };

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const { month: asked } = await searchParams;
  const { db, ledger, startDay } = await getAppContext();
  const thisMonth = currentMonth(startDay);
  // 앞으로의 달은 미리 등록된 내역이 있는 달까지만 넘어간다
  const lastDay = await lastTransactionDate(db, ledger.id);
  const lastMonth = lastDay ? periodOf(lastDay, startDay) : thisMonth;
  const last = lastMonth > thisMonth ? lastMonth : thisMonth;
  const month = asked && /^\d{4}-(0[1-9]|1[0-2])$/.test(asked) && asked <= last ? asked : thisMonth;
  // 아직 오지 않은 달에는 평소 지출이 없어서 지난달이나 평균과 비교하지 않는다
  const upcoming = month > thisMonth;
  const ongoing = month === thisMonth;
  const months = Array.from({ length: 6 }, (_, i) => shiftMonth(month, i - 5));
  const previous = months[4];

  const [{ data: txs }, { data: categories }, { data: methods }, { data: recurring, error: recurringError }] = await Promise.all([
    listTransactionsRange(db, ledger.id, months[0], month, startDay),
    listCategories(db, ledger.id),
    listPaymentMethods(db, ledger.id),
    listRecurring(db, ledger.id),
  ]);
  if (recurringError) throw recurringError;
  const rows = ((txs ?? []) as Transaction[]).map((t) => ({ ...t, amount: Number(t.amount) }));
  const names = new Map((categories ?? []).map((c) => [c.id, c.name]));
  const methodNames = new Map((methods ?? []).map((m) => [m.id, m.name]));

  const totals = monthlyTotals(rows, months, startDay);
  const { income, expense } = totals[5];

  // 아직 끝나지 않은 달은 지난달 전체가 아니라 같은 날짜까지와 비교한다
  const today = todayIso();
  const cutoff = ongoing ? nthDay(previous, periodProgress(today, month, startDay).elapsed, startDay) : null;
  const comparable = cutoff
    ? rows.filter((r) => r.occurred_on <= cutoff || (r.occurred_on > nthDay(previous, 31, startDay) && r.occurred_on <= today))
    : rows;
  const [before, now] = monthlyTotals(comparable, [previous, month], startDay);
  const futureExpense = expense - now.expense;
  const diff = now.expense - before.expense;
  const compare = !upcoming && before.expense > 0;
  const versus = ongoing ? "지난달 이맘때보다" : "지난달보다";

  const items = (recurring ?? []) as RecurringItem[];
  const owners = recurringOf(items, rows, startDay);
  // 카테고리와 결제수단은 반복 결제를 뺀 일반 지출만 나눈다
  // 묶는 기준(카테고리 id 또는 결제수단 이름)을 카테고리 자리에 넣어 같은 계산을 쓴다. 누르면 열리는 목록도 같은 기준이다
  const breakdown = (by: DetailBy, label: (key: string) => string) => {
    const keyed = (list: typeof rows) => list.filter((t) => !owners.has(t.id)).map((t) => ({ ...t, category_id: detailKey(t, by, names, methodNames) }));
    const changes = new Map(categoryChange(keyed(comparable), month, previous, startDay).map((c) => [c.categoryId, c.change]));
    return categoryChange(keyed(rows), month, previous, startDay)
      .filter((c) => c.amount > 0)
      .sort((a, b) => b.amount - a.amount)
      .map((c) => ({ name: label(c.categoryId ?? ""), href: detailUrl(month, by, c.categoryId ?? "", "general"), amount: c.amount, change: compare ? (changes.get(c.categoryId) ?? 0) : null }));
  };
  const categoryShares = breakdown("category", (id) => names.get(id) ?? "미분류");
  const paymentShares = breakdown("payment", (name) => name || "결제수단 없음");

  // 반복 결제는 미리 등록된 회차가 있어서 이번 달도 지난달 전체와 비교한다. 지난달에 없던 것은 비교하지 않는다
  // 항목의 카테고리와 회차는 이 달 내역을 따른다 (여러 건이면 가장 최근 것)
  const describe = (id: string) => {
    const item = items.find((i) => i.id === id)!;
    const tx = rows.find((t) => owners.get(t.id) === id && periodOf(t.occurred_on, startDay) === month)!;
    return { id, name: item.name, category: names.get(detailKey(tx, "category", names, methodNames)) ?? "미분류", round: roundOf(item, tx.occurred_on) };
  };
  const recurringShares = categoryChange(rows.filter((t) => owners.has(t.id)).map((t) => ({ ...t, category_id: owners.get(t.id)! })), month, previous, startDay)
    .filter((c) => c.amount > 0)
    .sort((a, b) => b.amount - a.amount)
    .map((c) => ({ ...describe(c.categoryId!), href: detailUrl(month, "recurring", c.categoryId!), amount: c.amount, change: !upcoming && c.previousAmount > 0 ? c.change : null }));

  const fixed = recurringShares.reduce((sum, r) => sum + r.amount, 0);

  const past = totals.slice(0, 5).filter((t) => t.expense > 0);
  const average = past.length ? Math.round(past.reduce((s, t) => s + t.expense, 0) / past.length) : null;

  return (
    <MonthSwipe month={month}>
      <ReportMonthSwitcher month={month} startDay={startDay} last={last} />

      <section aria-label="지출 요약" className="overflow-hidden rounded-2xl border border-line bg-surface">
        <div className="p-5">
          <p className="text-sm text-muted">{Number(month.slice(5))}월에 {upcoming ? "나갈 예정인 돈" : "쓴 돈"}</p>
          <p className="tabular mt-1 text-4xl font-bold tracking-tight">{formatWon(expense)}</p>
          {futureExpense > 0 && <p className="mt-1 text-xs text-muted">아직 나가지 않은 {formatWon(futureExpense)} 포함</p>}
          {upcoming && <p className="mt-1 text-xs text-muted">미리 등록된 내역만 더한 금액이에요. 평소 쓰는 돈은 들어 있지 않아요</p>}
          {compare && (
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
        {fixed > 0 && <RecurringSplit month={month} fixed={fixed} rest={expense - fixed} />}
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
          {!upcoming && average !== null && (
            <div className="flex justify-between px-5 py-2.5">
              <dt className="text-muted">앞선 {past.length}개월 평균 지출</dt>
              <dd className="font-semibold">{formatWon(average)}</dd>
            </div>
          )}
        </dl>
      </section>

      <SpendingBreakdown
        categories={categoryShares}
        payments={paymentShares}
        recurring={recurringShares}
        general={expense - fixed}
        allHref={detailUrl(month, "recurring", "")}
        hint={compare && expense > 0 ? `오른쪽 아래 숫자는 ${versus} 늘거나 준 금액이에요` : undefined}
        upcoming={upcoming}
        emptyText={`${monthLabel(month)} ${upcoming ? "예정된 " : ""}일반 지출이 없어요`}
      />

      <section className="rounded-2xl border border-line bg-surface p-4">
        <h2 className="mb-3 font-semibold">월별 수입·지출</h2>
        <MonthlyBars key={month} data={totals} />
      </section>
    </MonthSwipe>
  );
}
