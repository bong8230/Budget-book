import { notFound } from "next/navigation";
import { getAppContext } from "@/app/_lib/context";
import { toRows } from "@/app/_lib/rows";
import { formatWon, isMonthKey, monthLabel } from "@/components/format";
import { PageHeader } from "@/components/page-header";
import { TransactionTable } from "@/components/transaction-table";
import { countComments } from "@/lib/db/comments";
import { listCategories, listPaymentMethods, listTransactionsRange } from "@/lib/db/queries";
import { periodLabel, periodRange } from "@/lib/period";
import { detailKey, type DetailBy } from "@/lib/report/detail";

export const metadata = { title: "지출 목록 · 우리집 가계부" };

type Params = Record<"month" | "by" | "key" | "from", string | string[] | undefined>;

/** 카테고리나 결제수단 하나의 한 달 지출 */
export default async function SpendingDetailPage({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  const text = (name: keyof Params) => (typeof params[name] === "string" ? params[name] : "");
  const month = text("month");
  if (!isMonthKey(month)) notFound();
  const by: DetailBy = text("by") === "payment" ? "payment" : "category";
  const key = text("key");

  const { db, user, ledger, members, startDay } = await getAppContext();
  const [{ data: txs, error }, { data: categories }, { data: methods }, comments] = await Promise.all([
    listTransactionsRange(db, ledger.id, month, month, startDay),
    listCategories(db, ledger.id),
    listPaymentMethods(db, ledger.id),
    countComments(db, ledger.id),
  ]);
  if (error) throw error;
  const names = new Map((categories ?? []).map((c) => [c.id, c.name]));
  const methodNames = new Map((methods ?? []).map((m) => [m.id, m.name]));
  const title = by === "category" ? (key ? names.get(key) : "미분류") : key || "결제수단 없음";
  if (!title) notFound();

  const picked = (txs ?? []).filter((t) => t.type === "expense" && detailKey(t, by, names, methodNames) === key);
  const total = picked.reduce((sum, t) => sum + Number(t.amount), 0);
  const back = text("from") === "transactions" ? `/transactions?month=${month}` : `/reports?month=${month}${by === "payment" ? "&by=payment" : ""}#breakdown`;

  return (
    <>
      <PageHeader title={title} back={back} />
      <section aria-label="지출 합계" className="mb-4 rounded-2xl border border-line bg-surface p-5">
        <p className="text-sm text-muted">
          {monthLabel(month)}
          {startDay !== 1 && ` (${periodLabel(periodRange(month, startDay))})`}
        </p>
        <p className="tabular mt-1 flex items-baseline justify-between gap-3">
          <span className="text-3xl font-bold tracking-tight">{formatWon(total)}</span>
          <span className="text-sm text-muted">{picked.length}건</span>
        </p>
      </section>
      <TransactionTable items={toRows(picked, categories ?? [], members, user.id, methods ?? [])} comments={comments} openAll />
    </>
  );
}
