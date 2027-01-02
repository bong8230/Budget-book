import Link from "next/link";
import { getAppContext } from "@/app/_lib/context";
import { toOptions, toPaymentOptions } from "@/app/_lib/rows";
import { getRecurringStatus, listCategories, listInstallments, listDismissedSuggestions, listPaymentMethods, listRecurring, suggestRecurring, listTransactionsRange } from "@/lib/db/queries";
import { pickableTransactions, recurringFromTransaction, transactionName } from "@/lib/recurring/from-transaction";
import { recurringProgress } from "@/lib/recurring/remaining";
import type { InstallmentStatus, RecurringItem, RecurringStatus, RecurringSuggestion, Transaction } from "@/lib/db/types";
import { currentMonth, formatWon, monthLabel, shiftMonth, todayIso } from "@/components/format";
import { PageHeader } from "@/components/page-header";
import { ConfirmButton } from "@/components/form-bits";
import { acceptSuggestionAction, deleteInstallmentAction, deleteRecurringAction, dismissSuggestionAction } from "../actions";
import { RecurringForm } from "./recurring-form";

export const metadata = { title: "반복·할부 · 우리집 가계부" };

const WEEKDAY = ["일", "월", "화", "수", "목", "금", "토"];
const DELETE_RECURRING = "반복을 지울까요? 오늘까지의 내역은 남고, 앞으로 미리 등록된 내역은 함께 지워져요.";

function scheduleLabel(item: RecurringItem, today: string) {
  const start = new Date(`${item.start_date}T00:00:00Z`);
  const base =
    item.frequency === "weekly"
      ? `매주 ${WEEKDAY[start.getUTCDay()]}요일`
      : item.frequency === "yearly"
        ? `매년 ${start.getUTCMonth() + 1}월 ${start.getUTCDate()}일`
        : `매달 ${item.day_of_month === 31 ? "말" : item.day_of_month}일`;
  const progress = recurringProgress(item, today);
  const end = progress
    ? `${progress.total ? ` · ${progress.total}회 중 ${progress.total - progress.left}회차` : ""} · ${progress.end.slice(2).replaceAll("-", ".")}까지 ${progress.left}회 남음`
    : "";
  return base + end + (item.shift_holidays ? " · 쉬는 날이면 다음 평일" : "");
}

const ERRORS: Record<string, string> = {
  delete: "삭제하지 못했어요. 다시 시도해주세요.",
  installment: "할부를 지우지 못했어요. 다시 시도해주세요.",
  dismiss: "처리하지 못했어요. 다시 시도해주세요.",
  suggest: "등록하지 못했어요. 다시 시도해주세요.",
};

export default async function RecurringPage({ searchParams }: { searchParams: Promise<{ edit?: string; error?: string; pick?: string; q?: string; from?: string }> }) {
  const { edit, error, pick, q, from } = await searchParams;
  const { db, ledger, startDay } = await getAppContext();
  const month = currentMonth(startDay);
  const today = todayIso();

  if (pick) {
    const [{ data: txs }, { data: registered }] = await Promise.all([listTransactionsRange(db, ledger.id, shiftMonth(month, -2), month, startDay), listRecurring(db, ledger.id)]);
    return <PickTransaction items={pickableTransactions(txs ?? [], registered ?? [], q?.slice(0, 40)).slice(0, 50)} search={q?.slice(0, 40) ?? ""} />;
  }
  if (from && /^[0-9a-f-]{36}$/i.test(from)) {
    const [{ data: tx }, { data: categories }, { data: methods }] = await Promise.all([
      db.from("transactions").select("*").eq("id", from).eq("ledger_id", ledger.id).maybeSingle<Transaction>(),
      listCategories(db, ledger.id),
      listPaymentMethods(db, ledger.id),
    ]);
    if (tx) {
      return (
        <>
          <PageHeader title="반복 추가" back="/recurring?pick=1" />
          <section className="rounded-2xl border border-line bg-surface p-4">
            <p className="mb-3 text-xs text-muted">고른 내역은 이미 저장돼 있어서 다음 결제일부터 시작해요. 주기와 금액은 바꿀 수 있어요.</p>
            <RecurringForm key={tx.id} initial={recurringFromTransaction(tx, today)} categories={toOptions(categories ?? [])} paymentMethods={toPaymentOptions(methods ?? [])} />
          </section>
        </>
      );
    }
  }

  const [statuses, suggestions, { data: all }, { data: categories }, { data: methods }, installments, { data: dismissed }] = await Promise.all([
    getRecurringStatus(db, ledger.id, month, startDay).catch((): RecurringStatus[] => []),
    suggestRecurring(db, ledger.id).catch((): RecurringSuggestion[] => []),
    listRecurring(db, ledger.id),
    listCategories(db, ledger.id),
    listPaymentMethods(db, ledger.id),
    listInstallments(db, ledger.id, today).catch((): InstallmentStatus[] => []),
    listDismissedSuggestions(db, ledger.id),
  ]);
  const activeInstallments = installments.filter((i) => i.remainingCount > 0);
  const names = new Map((categories ?? []).map((c) => [c.id, c.name]));
  const items = (all ?? []) as RecurringItem[];
  const editing = items.find((i) => i.id === edit);
  const sorted = [...statuses].sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const expenses = sorted.filter((s) => s.item.type === "expense");
  const remaining = expenses.filter((s) => !s.matchedTransactionId || (s.matchedOn && s.matchedOn > today));
  const total = (rows: RecurringStatus[]) => rows.reduce((sum, r) => sum + Number(r.matchedAmount ?? r.item.amount), 0);

  // 수정은 따로 된 화면으로 보여 준다. 목록 아래 폼만 바뀌면 누른 반응이 보이지 않는다
  if (editing) {
    return (
      <>
        <PageHeader title={`‘${editing.name}’ 수정`} back="/recurring">
          <form action={deleteRecurringAction}>
            <input type="hidden" name="id" value={editing.id} />
            <ConfirmButton message={DELETE_RECURRING}>삭제</ConfirmButton>
          </form>
        </PageHeader>
        <section className="rounded-2xl border border-line bg-surface p-4">
          <RecurringForm key={editing.id} item={editing} categories={toOptions(categories ?? [])} paymentMethods={toPaymentOptions(methods ?? [])} />
        </section>
      </>
    );
  }

  return (
    <>
      <PageHeader title="반복·할부" back="/settings?group=money" />

      {error && ERRORS[error] && (
        <p role="alert" className="mb-3 rounded-xl border border-line bg-surface p-3 text-sm text-expense">
          {ERRORS[error]}
        </p>
      )}

      <section className="mb-6 rounded-2xl border border-line bg-surface p-4">
        <div className="flex items-baseline justify-between">
          <h2 className="font-semibold">{monthLabel(month)}</h2>
          <p className="tabular text-right text-sm">
            고정지출 <b>{formatWon(total(expenses))}</b>
            <span className="block text-muted">남은 {remaining.length}건 · {formatWon(total(remaining))}</span>
          </p>
        </div>
        {sorted.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted">월세·통신비·구독료처럼 반복되는 돈을 등록해보세요. 내역 입력 화면에서 ‘반복’을 골라도 돼요.</p>
        ) : (
          <ul className="mt-3 divide-y divide-line">
            {sorted.map((s) => {
              const planned = s.matchedOn && s.matchedOn > today;
              const done = Boolean(s.matchedTransactionId) && !planned;
              const overdue = !s.matchedTransactionId && s.dueDate < today;
              const date = s.matchedOn ?? s.dueDate;
              const day = `${Number(date.slice(5, 7))}/${Number(date.slice(8))}`;
              return (
                <li key={`${s.item.id}-${s.dueDate}`} className="flex items-center gap-3 py-2.5">
                  <span
                    aria-hidden
                    className={`grid size-6 shrink-0 place-items-center rounded-full text-xs ${done ? "bg-accent text-accent-ink" : "border border-line"}`}
                  >
                    {done ? "✓" : ""}
                  </span>
                  <span className="min-w-0 flex-1">
                    <Link href={`/recurring?edit=${s.item.id}`} className="block truncate">
                      {s.item.name}
                      <span aria-hidden className="text-muted">
                        {" "}
                        ›
                      </span>
                    </Link>
                    <span className={`block text-xs ${overdue ? "text-expense" : "text-muted"}`}>
                      {scheduleLabel(s.item, today)} · {planned ? `${day} 예정 · 미리 등록됨` : done ? "처리됨" : overdue ? "예정일 지남" : `${day} ${s.item.auto_create ? "자동 등록" : "예정"}`}
                    </span>
                  </span>
                  <span className="tabular text-sm">{formatWon(Number(s.matchedAmount ?? s.item.amount))}</span>
                  {!s.matchedTransactionId && !s.item.auto_create && (
                    <Link
                      href={`/transactions/new?recurring=${s.item.id}&date=${s.dueDate < today ? today : s.dueDate}`}
                      className="rounded-lg border border-line px-2.5 py-1 text-xs font-semibold"
                    >
                      입력
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        <p className="mt-3 text-xs text-muted">자동 등록 항목은 설정한 개월 수만큼 내역에 미리 들어가요. 미래 날짜의 내역은 예정으로 표시하고, 해당 날짜부터 처리됨으로 표시해요. 수동 항목은 키워드가 맞고 금액 차이가 10% 이내인 거래와 연결해요.</p>
      </section>

      {items.length > 0 && (
        <section className="mb-6 rounded-2xl border border-line bg-surface p-4" aria-label="등록된 반복">
          <h2 className="font-semibold">등록된 반복</h2>
          <ul className="mt-3 divide-y divide-line">
            {items.map((item) => (
              <li key={item.id} className="flex items-center gap-3 py-2.5">
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{item.name}</span>
                  <span className="tabular block text-xs text-muted">
                    {scheduleLabel(item, today)} · {formatWon(Number(item.amount))}
                  </span>
                </span>
                <Link href={`/recurring?edit=${item.id}`} aria-label={`${item.name} 수정`} className="text-sm text-accent">
                  수정
                </Link>
                <form action={deleteRecurringAction}>
                  <input type="hidden" name="id" value={item.id} />
                  <ConfirmButton message={DELETE_RECURRING}>삭제</ConfirmButton>
                </form>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="mb-6 rounded-2xl border border-line bg-surface p-4" aria-label="할부">
        <div className="flex items-baseline justify-between">
          <h2 className="font-semibold">할부 진행 중</h2>
          {activeInstallments.length > 0 && (
            <p className="tabular text-sm">
              남은 <b>{formatWon(activeInstallments.reduce((s, i) => s + i.remainingAmount, 0))}</b>
            </p>
          )}
        </div>
        {activeInstallments.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted">내역 입력에서 ‘할부’를 고르면 매달 나눠서 지출로 들어가요.</p>
        ) : (
          <ul className="mt-3 divide-y divide-line">
            {activeInstallments.map((i) => {
              const title = i.plan.memo || i.plan.merchant || (i.plan.category_id && names.get(i.plan.category_id)) || "할부";
              return (
                <li key={i.plan.id} className="flex items-center gap-3 py-2.5">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{title}</span>
                    <span className="tabular block text-xs text-muted">
                      {formatWon(Number(i.plan.total_amount))} · {i.paidCount}/{i.plan.months}회
                      {i.nextDate ? ` · 다음 ${Number(i.nextDate.slice(5, 7))}/${Number(i.nextDate.slice(8))}` : ""}
                    </span>
                  </span>
                  <span className="tabular text-sm">{formatWon(i.remainingAmount)}</span>
                  <form action={deleteInstallmentAction}>
                    <input type="hidden" name="id" value={i.plan.id} />
                    <ConfirmButton message={`‘${title}’의 남은 할부 ${i.remainingCount}회를 지울까요? 이미 지난 회차는 남아요.`}>삭제</ConfirmButton>
                  </form>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {(suggestions.length > 0 || (dismissed ?? []).length > 0) && (
        <section className="mb-6" aria-label="반복 결제 추천">
          <h2 className="mb-2 px-1 text-sm font-semibold text-muted">혹시 반복 결제인가요?</h2>
          <ul className="space-y-2">
            {suggestions.map((s) => (
              <li key={s.keyword} className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-4">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{s.merchant}</span>
                  <span className="tabular block text-xs text-muted">
                    최근 {s.months}개월 · 약 {formatWon(s.amount)}
                  </span>
                </span>
                <form action={dismissSuggestionAction}>
                  <input type="hidden" name="keyword" value={s.keyword} />
                  <button type="submit" aria-label={`${s.merchant} 반복 결제 아니에요`} className="rounded-xl border border-line px-3 py-2 text-sm text-muted">
                    아니에요
                  </button>
                </form>
                <form action={acceptSuggestionAction}>
                  <input type="hidden" name="merchant" value={s.merchant} />
                  <input type="hidden" name="keyword" value={s.keyword} />
                  <input type="hidden" name="amount" value={s.amount} />
                  <input type="hidden" name="day" value={Number(today.slice(8))} />
                  <button type="submit" className="rounded-xl bg-accent px-3 py-2 text-sm font-semibold text-accent-ink">
                    등록
                  </button>
                </form>
              </li>
            ))}
          </ul>
          {(dismissed ?? []).length > 0 && (
            <details className="mt-2 px-1 text-sm text-muted">
              <summary className="cursor-pointer py-2">추천에서 뺀 항목 {dismissed!.length}개</summary>
              <ul className="divide-y divide-line">
                {dismissed!.map(({ keyword }) => (
                  <li key={keyword} className="flex items-center justify-between gap-3 py-1">
                    <span className="truncate">{keyword}</span>
                    <form action={dismissSuggestionAction}>
                      <input type="hidden" name="keyword" value={keyword} />
                      <input type="hidden" name="restore" value="1" />
                      <button type="submit" aria-label={`${keyword} 다시 추천`} className="py-2 text-accent">
                        다시 추천
                      </button>
                    </form>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </section>
      )}

      <section id="form" className="scroll-mt-4 rounded-2xl border border-line bg-surface p-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="font-semibold">반복 추가</h2>
          <Link href="/recurring?pick=1" className="rounded-xl border border-accent px-3 py-1.5 text-sm font-semibold text-accent">
            지출 내역에서 고르기
          </Link>
        </div>
        <RecurringForm
          categories={toOptions(categories ?? [])}
          paymentMethods={toPaymentOptions(methods ?? [])}
        />
      </section>
    </>
  );
}

/** 최근 지출에서 하나를 골라 반복으로 등록한다 */
function PickTransaction({ items, search }: { items: Transaction[]; search: string }) {
  return (
    <>
      <PageHeader title="지출 내역에서 고르기" back="/recurring" />
      <form action="/recurring" className="mb-3 flex gap-2">
        <input type="hidden" name="pick" value="1" />
        <input
          name="q"
          type="search"
          defaultValue={search}
          aria-label="내역 검색"
          placeholder="예: 월세, 통신비"
          className="h-11 min-w-0 flex-1 rounded-xl border border-line bg-surface px-3 outline-none focus:border-accent"
        />
        <button type="submit" className="h-11 rounded-xl bg-accent px-4 font-semibold text-accent-ink">
          검색
        </button>
      </form>
      {items.length === 0 ? (
        <p className="rounded-2xl border border-line bg-surface p-8 text-center text-sm text-muted">최근 3개월 지출에서 고를 내역이 없어요</p>
      ) : (
        <ul aria-label="최근 3개월 지출" className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
          {items.map((tx) => (
            <li key={tx.id}>
              <Link href={`/recurring?from=${tx.id}`} className="flex items-center gap-3 px-4 py-3 active:bg-surface-2">
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{transactionName(tx)}</span>
                  <span className="tabular block text-xs text-muted">
                    {Number(tx.occurred_on.slice(5, 7))}월 {Number(tx.occurred_on.slice(8))}일
                  </span>
                </span>
                <span className="tabular text-sm">{formatWon(Number(tx.amount))}</span>
                <span aria-hidden className="text-muted">
                  ›
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
