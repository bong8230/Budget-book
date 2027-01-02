import Link from "next/link";
import { cookies } from "next/headers";
import { getAppContext } from "@/app/_lib/context";
import { sumByType, toRows } from "@/app/_lib/rows";
import { getMonthlyBudget, getRecurringStatus, listCategories, listPaymentMethods, listCardSpending, listRecurring, listTransactions } from "@/lib/db/queries";
import { countsRecurring, HOME_RECURRING_COOKIE } from "@/lib/home-view";
import { recurringOf } from "@/lib/recurring";
import { billedAmount, upcomingBillings } from "@/lib/billing";
import { periodLabel, periodProgress } from "@/lib/period";
import { BudgetGauge } from "@/components/budget-gauge";
import { TransactionList } from "@/components/transaction-list";
import { VoiceAdd } from "@/components/voice-add";
import { currentMonth, dayUrl, formatWon, monthLabel, todayIso } from "@/components/format";

export default async function HomePage() {
  const { db, user, ledger, members, startDay } = await getAppContext();
  const month = currentMonth(startDay);

  const [{ data: txs }, { data: categories }, { data: budget }, { count: pending }, { data: methods }, recurring, { data: items }, store] = await Promise.all([
    listTransactions(db, ledger.id, month, startDay),
    listCategories(db, ledger.id),
    getMonthlyBudget(db, ledger.id, `${month}-01`),
    db.from("imports").select("id", { count: "exact", head: true }).eq("ledger_id", ledger.id).eq("status", "pending")
      .or(`and(owner_id.eq.${user.id},or(shared_at.is.null,auto_shared.eq.true)),and(owner_id.neq.${user.id},shared_at.not.is.null)`),
    listPaymentMethods(db, ledger.id),
    getRecurringStatus(db, ledger.id, month, startDay).catch(() => []),
    listRecurring(db, ledger.id),
    cookies(),
  ]);
  const today = todayIso();
  const upcoming = recurring.filter((r) => r.item.type !== "income" && (!r.matchedTransactionId || (r.matchedOn && r.matchedOn > today)))
    .map((r) => ({ item: r.item, date: r.matchedOn ?? r.dueDate, amount: Number(r.matchedAmount ?? r.item.amount), registered: Boolean(r.matchedTransactionId) }))
    .sort((a, b) => a.date.localeCompare(b.date));
  const upcomingTotal = upcoming.reduce((sum, r) => sum + r.amount, 0);
  const progress = periodProgress(today, month, startDay);

  const transactions = txs ?? [];
  const posted = transactions.filter((t) => t.occurred_on <= today);
  // 리포트와 같은 금액이 되도록 이번 달에 미리 등록된 내역까지 더한다
  const { income, expense } = sumByType(transactions);
  const owners = recurringOf(items ?? [], transactions, startDay);
  const fixedExpense = sumByType(transactions.filter((t) => owners.has(t.id))).expense;
  const future = transactions.filter((t) => t.occurred_on > today);
  const unregistered = recurring.filter((r) => r.item.type === "expense" && !r.matchedTransactionId).reduce((sum, r) => sum + Number(r.item.amount), 0);
  const recent = toRows(posted.slice(0, 5), categories ?? [], members, user.id, methods ?? []);
  const pendingCount = pending ?? 0;

  // 결제일을 정해 둔 카드만 다음 카드값을 보여 준다
  const emptyPayment = posted.filter((t) => t.type === "expense" && !t.payment_method_id).length;
  const cards = (methods ?? []).flatMap((m) => (m.billing_day && m.billing_cutoff_day ? [{ id: m.id as string, name: m.name as string, billings: upcomingBillings(today, m.billing_day, m.billing_cutoff_day) }] : []));
  const periods = cards.flatMap((c) => c.billings);
  const { data: cardSpending } = cards.length
    ? await listCardSpending(db, ledger.id, cards.map((c) => c.id), periods.map((b) => b.from).sort()[0], periods.map((b) => b.to).sort().at(-1)!)
    : { data: null };
  // 읽지 못했으면 0원으로 보이지 않게 숨긴다
  const cardBills = (cardSpending ? cards : [])
    .flatMap((c) => c.billings.map((b) => ({ ...b, id: c.id, name: c.name, amount: billedAmount(cardSpending ?? [], c.id, b) })))
    .sort((a, b) => a.payOn.localeCompare(b.payOn) || a.name.localeCompare(b.name));

  // 등록된 것은 그 달 목록에서 그날을 펼쳐 보여 주고, 아직 없는 것은 입력 화면을 연다
  const upcomingRow = (r: (typeof upcoming)[number]) => (
    <li key={`${r.item.id}-${r.date}`}>
      <Link
        href={r.registered ? dayUrl(r.date) : `/transactions/new?recurring=${r.item.id}&date=${r.date < today ? today : r.date}`}
        className="tabular -mx-2 flex min-h-11 items-center justify-between gap-3 rounded-xl px-2 active:bg-surface-2"
      >
        <span className={`min-w-0 truncate ${r.date < today ? "text-expense" : ""}`}>
          {startDay > 1 && `${Number(r.date.slice(5, 7))}월 `}
          {Number(r.date.slice(8))}일 {r.item.name}
          {r.date < today ? " (지남)" : ""}
        </span>
        <span className="shrink-0 text-muted">
          {formatWon(r.amount)}
          <span aria-hidden className="ml-2">›</span>
        </span>
      </Link>
    </li>
  );

  return (
    <div className="space-y-4">
      <header className="flex items-center justify-between gap-3 px-1">
        <div className="min-w-0">
          <h1 className="truncate text-lg font-bold">{ledger.name}</h1>
          <p className="text-sm text-muted">{monthLabel(month)}</p>
        </div>
        <div className="-mr-2 flex shrink-0">
          <Link href="/message" aria-label="메시지 보내기" className="grid size-11 place-items-center rounded-full active:bg-surface-2">
            <svg aria-hidden width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M20.5 3.5 3.5 10l7 3.5 3.5 7zM10.5 13.5l4-4" />
            </svg>
          </Link>
          <Link
            href="/inbox"
            aria-label={pendingCount > 0 ? `확인 대기 ${pendingCount}건` : "확인 대기"}
            className="relative grid size-11 place-items-center rounded-full active:bg-surface-2"
          >
            <svg aria-hidden width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M6 9.5a6 6 0 0 1 12 0c0 5 2 6.5 2 6.5H4s2-1.5 2-6.5M10 19.5a2.2 2.2 0 0 0 4 0" />
            </svg>
            {pendingCount > 0 && (
              <span aria-hidden className="tabular absolute top-1 right-0.5 min-w-[1.125rem] rounded-full bg-expense px-1 text-center text-[11px] leading-[1.125rem] font-semibold text-white">
                {pendingCount > 99 ? "99+" : pendingCount}
              </span>
            )}
          </Link>
        </div>
      </header>

      <BudgetGauge limit={budget ? Number(budget.amount) : null} spent={expense}
        fixed={fixedExpense}
        future={{ all: sumByType(future).expense, rest: sumByType(future.filter((t) => !owners.has(t.id))).expense, income: sumByType(future).income }}
        withRecurring={countsRecurring(store.get(HOME_RECURRING_COOKIE)?.value)}
        income={income}
        unregistered={unregistered}
        daysLeft={progress.left} elapsed={progress.elapsed / progress.total} />

      <section aria-label="말로 추가">
        <VoiceAdd />
      </section>

      {recurring.length > 0 && (
        <section className="rounded-2xl border border-line bg-surface p-4">
          <Link href="/recurring" className="flex items-baseline justify-between">
            <h2 className="font-semibold">이번 달 나갈 돈</h2>
            <span className="tabular text-sm">
              {upcoming.length > 0 ? (
                <>
                  {upcoming.length}건 · <span className="font-semibold">{formatWon(upcomingTotal)}</span>
                </>
              ) : (
                <span className="text-income">모두 처리됨</span>
              )}
            </span>
          </Link>
          {upcoming.length > 0 && (
            <ul className="mt-2 divide-y divide-line text-sm">
              {upcoming.slice(0, 3).map(upcomingRow)}
            </ul>
          )}
          {upcoming.length > 3 && (
            <details className="border-t border-line text-sm">
              <summary className="flex min-h-11 cursor-pointer list-none items-center justify-center text-muted [&::-webkit-details-marker]:hidden">나머지 {upcoming.length - 3}건 보기</summary>
              <ul className="divide-y divide-line border-t border-line">{upcoming.slice(3).map(upcomingRow)}</ul>
            </details>
          )}
        </section>
      )}

      {cardSpending && (
        <section className="rounded-2xl border border-line bg-surface p-4">
          <Link href="/settings/payment-methods" className="flex items-baseline justify-between">
            <h2 className="font-semibold">카드 결제 예정</h2>
            <span className="text-xs text-muted">가계부에 적은 금액 기준</span>
          </Link>
          <ul className="mt-2 divide-y divide-line text-sm">
            {cardBills.map((b) => (
              <li key={`${b.id}-${b.payOn}`}>
                <Link href={`/cards/${b.id}?pay=${b.payOn}`} className="-mx-2 flex items-center justify-between gap-3 rounded-xl px-2 py-2 active:bg-surface-2">
                <span className="min-w-0">
                  <span className="block truncate">
                    {Number(b.payOn.slice(5, 7))}월 {Number(b.payOn.slice(8))}일 {b.name}
                  </span>
                  <span className="block text-xs text-muted">
                    {periodLabel(b)} 사용분{b.open ? " · 쓰는 중" : ""}
                  </span>
                </span>
                <span className="tabular shrink-0 font-semibold">
                  {formatWon(b.amount)}
                  <span aria-hidden className="ml-2 font-normal text-muted">›</span>
                </span>
                </Link>
              </li>
            ))}
          </ul>
          {emptyPayment > 0 && (
            <Link href="/settings/payment-methods/fill" className="mt-2 flex justify-between gap-2 border-t border-line pt-3 text-xs">
              <span className="text-muted">이번 달 지출 {emptyPayment}건은 결제수단이 비어 빠졌어요</span>
              <span className="shrink-0 font-semibold text-accent">채우기</span>
            </Link>
          )}
        </section>
      )}

      <section>
        <div className="mb-2 flex items-baseline justify-between px-1">
          <h2 className="font-semibold">최근 내역</h2>
          <Link href="/transactions" className="text-sm text-accent">
            전체 보기
          </Link>
        </div>
        <TransactionList items={recent} emptyText="오른쪽 아래 + 버튼으로 첫 내역을 입력해보세요" />
      </section>
    </div>
  );
}
