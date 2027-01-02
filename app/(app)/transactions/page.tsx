import { RuleSuggestion } from "@/components/rule-suggestion";
import { getAppContext } from "@/app/_lib/context";
import { sumByType, toOptions, toRows } from "@/app/_lib/rows";
import { listCategories, listPaymentMethods, listRecurring, listTransactions, findTransactions } from "@/lib/db/queries";
import { countComments } from "@/lib/db/comments";
import { MonthSwipe } from "@/components/month-swipe";
import { MonthSwitcher } from "@/components/month-switcher";
import { SearchButton, SearchPanel } from "@/components/transaction-search";
import { TransactionTable } from "@/components/transaction-table";
import { MonthCalendar } from "@/components/month-calendar";
import Link from "next/link";
import { periodOf } from "@/lib/period";
import { conditionCount, readFilter } from "@/lib/search";
import { PageHeader } from "@/components/page-header";
import { roundsOf } from "@/lib/recurring/remaining";
import { detailKey, detailUrl } from "@/lib/report/detail";
import { dayUrl, formatWon, isMonthKey, monthLabel } from "@/components/format";

function seoulToday() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

export const metadata = { title: "내역 · 우리집 가계부" };

export default async function TransactionsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined> & { month?: string; view?: string; day?: string; suggest?: string; cat?: string }> }) {
  const params = await searchParams;
  const { month: raw, view, day: rawDay, suggest, cat } = params;
  const filter = readFilter(params);
  const filtered = Boolean(filter.q) || conditionCount(filter) > 0;
  const searching = filtered || params.search === "1";
  const today = seoulToday();
  const calendar = view !== "list"; // 기본은 달력
  const { db, user, ledger, members, startDay } = await getAppContext();
  // 날짜가 있으면 그 날짜가 속한 달을 연다 (달 시작일에 따라 주소의 month 와 다를 수 있다)
  const pickedDay = rawDay && /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(rawDay) ? rawDay : null;
  const month = pickedDay ? periodOf(pickedDay, startDay) : isMonthKey(raw) ? raw : periodOf(today, startDay);

  const [{ data: txs, error }, { data: categories }, { data: methods }, { data: recurring }, comments] = await Promise.all([
    searching ? (filtered ? findTransactions(db, ledger.id, filter) : { data: [], error: null }) : listTransactions(db, ledger.id, month, startDay),
    listCategories(db, ledger.id),
    listPaymentMethods(db, ledger.id),
    listRecurring(db, ledger.id),
    countComments(db, ledger.id),
  ]);
  if (error) throw error;
  const transactions = txs ?? [];
  const { income, expense } = sumByType(transactions);
  const futureExpense = sumByType(transactions.filter((t) => t.occurred_on > today)).expense;
  const futureNote = futureExpense > 0 && <small className="block text-xs font-normal text-muted">아직 나가지 않은 {formatWon(futureExpense)} 포함</small>;
  const rows = toRows(transactions, categories ?? [], members, user.id, methods ?? [], roundsOf(recurring ?? [], transactions, startDay));
  if (searching) {
    const options = {
      categories: toOptions(categories ?? []),
      payments: (methods ?? []).map((m) => ({ id: m.id as string, name: m.name as string })),
      authors: members.map((m) => ({ id: m.userId, name: m.userId === user.id ? "나" : m.name })),
    };
    return (
      <div className="space-y-4">
        <SearchPanel filter={filter} options={options} open={!filtered} />
        {filtered && <p className="tabular text-sm font-semibold">{rows.length === 300 ? "최근 " : ""}{rows.length}건 · 지출 합계 {formatWon(expense)}{income > 0 && ` · 수입 합계 ${formatWon(income)}`}{futureNote}</p>}
        {!filtered ? null : rows.length ? <TransactionTable key={JSON.stringify(filter)} items={rows} comments={comments} openAll /> : (
          <p className="rounded-2xl border border-line bg-surface p-8 text-center text-sm text-muted">검색 결과가 없어요</p>
        )}
      </div>
    );
  }

  const byCategory = new Map<string, number>();
  const names = new Map((categories ?? []).map((c) => [c.id, c.name]));
  for (const t of transactions) {
    if (t.type !== "expense") continue;
    const key = detailKey(t, "category", names, new Map());
    byCategory.set(key, (byCategory.get(key) ?? 0) + Number(t.amount));
  }
  const top = [...byCategory.entries()].sort((a, b) => b[1] - a[1]);

  // 달력에서 날짜를 누르면 그날만 펼쳐진 한 달 목록이 열린다. 뒤로 가면 달력으로 돌아간다
  if (pickedDay) {
    return (
      <div key={pickedDay} className="page-enter">
        <div className="relative">
          <PageHeader title={monthLabel(month)} back={`/transactions?month=${month}`}>
            <span className="tabular whitespace-nowrap text-sm font-semibold">{formatWon(expense)}</span>
            <SearchButton />
          </PageHeader>
        </div>
        {/* 제목 줄에 함께 두면 좁은 화면에서 제목이 두 줄로 꺾인다 */}
        {futureNote && <p className="tabular -mt-3 mb-3 text-right">{futureNote}</p>}
        {suggest && cat && names.has(cat) && (
          <RuleSuggestion keyword={suggest.slice(0, 40)} categoryId={cat} categoryName={names.get(cat)!} />
        )}
        <TransactionTable items={rows} comments={comments} openDay={pickedDay} scroll />
      </div>
    );
  }

  return (
    <MonthSwipe month={month}>
      <div className="relative flex items-center justify-between gap-1">
        <div className="min-w-0 flex-1">
          <MonthSwitcher month={month} startDay={startDay} basePath="/transactions" query={calendar ? undefined : "view=list"} />
        </div>
        <SearchButton />
        <ViewToggle month={month} calendar={calendar} />
      </div>

      <section className="tabular grid grid-cols-3 divide-x divide-line rounded-2xl border border-line bg-surface py-4 text-center text-sm">
        <div>
          <p className="text-xs text-muted">수입</p>
          <p className="mt-0.5 font-semibold text-income">{formatWon(income)}</p>
        </div>
        <div>
          <p className="text-xs text-muted">지출</p>
          <p className="mt-0.5 font-semibold">{formatWon(expense)}</p>
        </div>
        <div>
          <p className="text-xs text-muted">합계</p>
          <p className={`mt-0.5 font-semibold ${income - expense < 0 ? "text-expense" : ""}`}>{formatWon(income - expense)}</p>
        </div>
        {futureExpense > 0 && <div className="col-span-3 mt-2">{futureNote}</div>}
      </section>

      {top.length > 0 && (
        <details className="rounded-2xl border border-line bg-surface p-4">
          <summary className="cursor-pointer text-sm font-semibold">카테고리별 지출</summary>
          <ul className="mt-2 divide-y divide-line">
            {top.map(([id, amount]) => (
              <li key={id} className="text-sm">
                <Link href={detailUrl(month, "category", id, "transactions")} className="-mx-2 block rounded-xl px-2 py-2.5 active:bg-surface-2">
                  <div className="tabular flex justify-between">
                    <span>{names.get(id) ?? "미분류"}</span>
                    <span>
                      {formatWon(amount)} <span className="text-muted">({Math.round((amount / expense) * 100)}%)<span aria-hidden className="ml-2">›</span></span>
                    </span>
                  </div>
                  <div className="mt-1 h-1.5 rounded-full bg-surface-2">
                    <div className="h-full rounded-full bg-accent" style={{ width: `${(amount / top[0][1]) * 100}%` }} />
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </details>
      )}

      {calendar ? (
        <MonthCalendar month={month} startDay={startDay} items={rows} today={today} hrefFor={dayUrl} />
      ) : (
        <TransactionTable items={rows} comments={comments} openDay={rows[0]?.occurredOn ?? null} />
      )}
    </MonthSwipe>
  );
}

function ViewToggle({ month, calendar }: { month: string; calendar: boolean }) {
  const base = "rounded-full px-3 py-1.5";
  return (
    <nav aria-label="보기 방식" className="flex shrink-0 rounded-full border border-line bg-surface p-0.5 text-sm">
      <Link href={`/transactions?month=${month}&view=list`} aria-current={calendar ? undefined : "page"} className={`${base} ${calendar ? "text-muted" : "bg-accent font-semibold text-accent-ink"}`}>
        목록
      </Link>
      <Link
        href={`/transactions?month=${month}`}
        aria-current={calendar ? "page" : undefined}
        className={`${base} ${calendar ? "bg-accent font-semibold text-accent-ink" : "text-muted"}`}
      >
        달력
      </Link>
    </nav>
  );
}
