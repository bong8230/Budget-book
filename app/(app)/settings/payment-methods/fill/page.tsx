import { getAppContext } from "@/app/_lib/context";
import { PageHeader } from "@/components/page-header";
import { todayIso } from "@/components/format";
import { listEmptyPayment, listPaymentMethods } from "@/lib/db/queries";
import { entryParts } from "@/lib/report/memo-parts";
import { FillForm } from "./fill-form";

export const metadata = { title: "빈 결제수단 채우기 · 우리집 가계부" };

export default async function FillPaymentPage() {
  const { db, ledger } = await getAppContext();
  const [{ data, error }, { data: methods }] = await Promise.all([listEmptyPayment(db, ledger.id, todayIso()), listPaymentMethods(db, ledger.id)]);
  if (error) throw error;
  const items = (data ?? []).map((t) => {
    const { title, note, payment } = entryParts(t);
    return { id: t.id, date: t.occurred_on, title, note, payment, amount: Number(t.amount) };
  });

  return (
    <>
      <PageHeader title="빈 결제수단 채우기" back="/settings/payment-methods" />
      <p className="-mt-2 mb-4 px-1 text-sm text-muted">
        {items.length > 0 ? "결제수단이 비어 있는 지출이에요. 같은 카드로 쓴 것을 고르고 아래에서 결제수단을 정하세요." : "결제수단이 빈 지출이 없어요."}
      </p>
      {items.length > 0 && <FillForm items={items} methods={(methods ?? []).map((m) => ({ id: m.id, name: m.name }))} />}
    </>
  );
}
