import { notFound } from "next/navigation";
import { getAppContext } from "@/app/_lib/context";
import { toRows } from "@/app/_lib/rows";
import { formatWon, isMonthKey, monthLabel } from "@/components/format";
import { PageHeader } from "@/components/page-header";
import { TransactionTable } from "@/components/transaction-table";
import { countComments } from "@/lib/db/comments";
import { listCategories, listPaymentMethods, listRecurring, listTransactionsRange } from "@/lib/db/queries";
import { periodLabel, periodRange } from "@/lib/period";
import { recurringOf } from "@/lib/recurring";
import { roundsOf } from "@/lib/recurring/remaining";
import { detailKey } from "@/lib/report/detail";

export const metadata = { title: "지출 목록 · 우리집 가계부" };

type Params = Record<"month" | "by" | "key" | "from" | "kind", string | string[] | undefined>;

/** 카테고리, 결제수단, 반복 결제 하나의 한 달 지출 */
export default async function SpendingDetailPage({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  const text = (name: keyof Params) => (typeof params[name] === "string" ? params[name] : "");
  const month = text("month");
  if (!isMonthKey(month)) notFound();
  const asked = text("by");
  const by = asked === "payment" || asked === "recurring" ? asked : "category";
  const key = text("key");

  const { db, user, ledger, members, startDay } = await getAppContext();
  const [{ data: txs, error }, { data: categories }, { data: methods }, { data: recurring, error: recurringError }, comments] = await Promise.all([
    listTransactionsRange(db, ledger.id, month, month, startDay),
    listCategories(db, ledger.id),
    listPaymentMethods(db, ledger.id),
    listRecurring(db, ledger.id),
    countComments(db, ledger.id),
  ]);
  if (error) throw error;
  if (recurringError) throw recurringError;
  const names = new Map((categories ?? []).map((c) => [c.id, c.name]));
  const methodNames = new Map((methods ?? []).map((m) => [m.id, m.name]));
  const items = recurring ?? [];
  const title =
    by === "recurring" ? (key ? items.find((i) => i.id === key)?.name : "일반 지출") : by === "category" ? (key ? names.get(key) : "미분류") : key || "결제수단 없음";
  if (!title) notFound();

  const owners = recurringOf(items, txs ?? [], startDay);
  const general = text("kind") === "general";
  const picked = (txs ?? []).filter((t) => t.type === "expense" && !(general && owners.has(t.id)) && (by === "recurring" ? (owners.get(t.id) ?? "") : detailKey(t, by, names, methodNames)) === key);
  const total = picked.reduce((sum, t) => sum + Number(t.amount), 0);
  // 반복 결제는 보던 카테고리가 펼쳐진 채로 돌아간다
  const view = by === "category" ? "&by=category" : by === "payment" ? "&by=payment" : `&by=recurring&open=${encodeURIComponent(key)}`;
  const back =
    text("from") === "transactions" ? `/transactions?month=${month}` : by === "recurring" && !key ? `/reports?month=${month}&by=category#breakdown` : `/reports?month=${month}${view}#breakdown`;

  return (
    <>
      <PageHeader title={title} back={back} />
      <section aria-label="지출 합계" className="mb-4 rounded-2xl border border-line bg-surface p-5">
        <p className="text-sm text-muted">
          {monthLabel(month)}
          {general && " 일반 지출"}
          {startDay !== 1 && ` (${periodLabel(periodRange(month, startDay))})`}
        </p>
        <p className="tabular mt-1 flex items-baseline justify-between gap-3">
          <span className="text-3xl font-bold tracking-tight">{formatWon(total)}</span>
          <span className="text-sm text-muted">{picked.length}건</span>
        </p>
      </section>
      <TransactionTable items={toRows(picked, categories ?? [], members, user.id, methods ?? [], roundsOf(items, picked, startDay))} comments={comments} openAll />
    </>
  );
}
