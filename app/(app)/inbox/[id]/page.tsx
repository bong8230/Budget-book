import { notFound } from "next/navigation";
import { getAppContext } from "@/app/_lib/context";
import { toOptions, toPaymentOptions } from "@/app/_lib/rows";
import { learnedTitle, listCategories, listPaymentMethods } from "@/lib/db/queries";
import { notificationTime } from "@/lib/import/parse";
import type { ImportItem } from "@/lib/db/types";
import { TransactionForm } from "@/components/transaction-form";
import { PageHeader } from "@/components/page-header";
import { acceptImportAction } from "../../actions";

export const metadata = { title: "수정 후 등록 · 우리집 가계부" };

export default async function ReviewImportPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { db, ledger } = await getAppContext();
  const [{ data: item }, { data: categories }, { data: methods }] = await Promise.all([
    db.from("imports").select("*").eq("id", id).eq("status", "pending").maybeSingle<ImportItem>(),
    listCategories(db, ledger.id),
    listPaymentMethods(db, ledger.id),
  ]);
  if (!item) notFound();
  const title = await learnedTitle(db, ledger.id, item.merchant);

  return (
    <>
      <PageHeader title="수정 후 등록" back="/inbox" />
      <p className="mb-3 rounded-xl border border-line bg-surface p-3 text-xs break-all whitespace-pre-wrap text-muted">{item.raw_text}</p>
      <TransactionForm
        categories={toOptions(categories ?? [])}
        paymentMethods={toPaymentOptions(methods ?? [])}
        action={acceptImportAction}
        hidden={{ importId: item.id, merchant: item.merchant ?? "" }}
        submitLabel="등록"
        allowTime
        initial={{
          type: item.type ?? "expense",
          amount: item.amount != null ? Number(item.amount) : 0,
          occurredOn: item.occurred_on ?? undefined,
          occurredTime: notificationTime(item.raw_text),
          categoryId: item.category_id,
          paymentMethodId: item.payment_method_id,
          // 상호명은 메모에 남기고, 전에 이 가게를 적은 이름이 있으면 지출내역에 넣는다
          title: title ?? item.merchant ?? "",
          memo: item.merchant ?? "",
        }}
      />
    </>
  );
}
