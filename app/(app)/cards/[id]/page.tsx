import { notFound } from "next/navigation";
import { getAppContext } from "@/app/_lib/context";
import { toRows } from "@/app/_lib/rows";
import { formatWon } from "@/components/format";
import { PageHeader } from "@/components/page-header";
import { TransactionTable } from "@/components/transaction-table";
import { upcomingBillings } from "@/lib/billing";
import { countComments } from "@/lib/db/comments";
import { listCategories, listPaymentMethods, listRecurring, listTransactionsDays } from "@/lib/db/queries";
import { periodLabel } from "@/lib/period";
import { roundsOf } from "@/lib/recurring/remaining";

export const metadata = { title: "카드 사용 내역 · 우리집 가계부" };

/** 카드 결제일 하루에 빠져나갈 금액이 무엇을 쓴 것인지 */
export default async function CardBillPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ pay?: string | string[] }> }) {
  const [{ id }, { pay }] = await Promise.all([params, searchParams]);
  if (typeof pay !== "string" || !/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(pay)) notFound();
  const { db, user, ledger, members, startDay } = await getAppContext();
  const { data: methods } = await listPaymentMethods(db, ledger.id);
  const card = (methods ?? []).find((m) => m.id === id);
  if (!card?.billing_day || !card.billing_cutoff_day) notFound();
  const bill = upcomingBillings(pay, card.billing_day, card.billing_cutoff_day)[0];
  if (bill.payOn !== pay) notFound();
  const [{ data: txs, error }, { data: categories }, { data: recurring }, comments] = await Promise.all([
    listTransactionsDays(db, ledger.id, bill.from, bill.to),
    listCategories(db, ledger.id),
    listRecurring(db, ledger.id),
    countComments(db, ledger.id),
  ]);
  if (error) throw error;
  const used = (txs ?? []).filter((t) => t.type === "expense" && t.payment_method_id === id);
  return (
    <>
      <PageHeader title={card.name} back="/" />
      <section aria-label="카드 결제 금액" className="mb-4 rounded-2xl border border-line bg-surface p-5">
        <p className="text-sm text-muted">
          {Number(pay.slice(5, 7))}월 {Number(pay.slice(8))}일 결제 · {periodLabel(bill)} 사용분
        </p>
        <p className="tabular mt-1 flex items-baseline justify-between gap-3">
          <span className="text-3xl font-bold tracking-tight">{formatWon(used.reduce((sum, t) => sum + Number(t.amount), 0))}</span>
          <span className="text-sm text-muted">{used.length}건</span>
        </p>
      </section>
      {used.length ? (
        <TransactionTable items={toRows(used, categories ?? [], members, user.id, methods ?? [], roundsOf(recurring ?? [], used, startDay))} comments={comments} openAll />
      ) : (
        <p className="rounded-2xl border border-line bg-surface p-8 text-center text-sm text-muted">이 기간에 쓴 내역이 없어요</p>
      )}
    </>
  );
}
