import { cookies } from "next/headers";
import { parseTimeInput, TIME_INPUT_COOKIE } from "@/lib/time-input";
import { notFound } from "next/navigation";
import { getAppContext, memberName } from "@/app/_lib/context";
import { toOptions, toPaymentOptions } from "@/app/_lib/rows";
import { learnedTitle, listCategories, listPaymentMethods } from "@/lib/db/queries";
import { estimateWon, foreignAmount, foreignLabel } from "@/lib/import/foreign";
import { importTime, readPending } from "@/lib/import/parse";
import { matchPaymentMethod } from "@/lib/rules/match";
import type { ImportItem } from "@/lib/db/types";
import { TransactionForm } from "@/components/transaction-form";
import { formatWon, todayIso } from "@/components/format";
import { PageHeader } from "@/components/page-header";
import { acceptImportAction } from "../../actions";

export const metadata = { title: "수정 후 등록 · 우리집 가계부" };

export default async function ReviewImportPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { db, ledger, members, user } = await getAppContext();
  const [{ data: item }, { data: categories }, { data: methods }] = await Promise.all([
    db.from("imports").select("*").eq("ledger_id", ledger.id).eq("id", id).eq("status", "pending").maybeSingle<ImportItem>(),
    listCategories(db, ledger.id),
    listPaymentMethods(db, ledger.id),
  ]);
  if (!item || (item.owner_id !== user.id && !item.shared_at)) notFound();
  const { merchant, day, type, amount } = readPending(item);
  const method = item.payment_method_id ?? matchPaymentMethod(`${item.app_name ?? ""} ${item.raw_text}`, methods ?? [])?.id ?? null;
  const foreign = amount == null ? foreignAmount(item.raw_text) : null;
  const [title, won] = await Promise.all([learnedTitle(db, ledger.id, merchant), foreign && estimateWon(foreign, day ?? todayIso())]);

  return (
    <>
      <PageHeader title="수정 후 등록" back="/inbox" />
      {item.owner_id !== user.id && <p className="mb-2 text-sm font-semibold text-accent">{memberName(members, item.owner_id, user.id)}{item.auto_shared ? "님 카드 알림이에요" : "님이 부탁했어요"}</p>}
      <p className="mb-3 rounded-xl border border-line bg-surface p-3 text-xs break-all whitespace-pre-wrap text-muted">{item.raw_text}</p>
      {foreign && (
        <p className="tabular mb-3 px-1 text-sm text-muted">
          {won ? `${foreignLabel(foreign)}를 그날 환율로 바꾼 ${formatWon(won)}이에요. 실제 청구 금액과 다르면 고쳐주세요.` : `${foreignLabel(foreign)} 결제예요. 원화 금액을 넣어주세요.`}
        </p>
      )}
      <TransactionForm
        categories={toOptions(categories ?? [])}
        paymentMethods={toPaymentOptions(methods ?? [])}
        action={acceptImportAction}
        hidden={{ importId: item.id, merchant: merchant ?? "" }}
        submitLabel="등록"
        allowTime
        timeMode={parseTimeInput((await cookies()).get(TIME_INPUT_COOKIE)?.value)}
        initial={{
          type: type ?? "expense",
          amount: Number(amount ?? won ?? 0),
          occurredOn: day ?? undefined,
          occurredTime: importTime(item.raw_text, item.received_at, day),
          categoryId: item.category_id,
          paymentMethodId: method,
          // 상호명은 메모에 남기고, 전에 이 가게를 적은 이름이 있으면 지출내역에 넣는다
          title: title ?? merchant ?? "",
          memo: [merchant, foreign && foreignLabel(foreign)].filter(Boolean).join(" "),
        }}
      />
    </>
  );
}
