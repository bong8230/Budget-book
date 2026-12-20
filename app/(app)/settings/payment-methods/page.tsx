import { getAppContext, memberName } from "@/app/_lib/context";
import { listImportShares, listPaymentMethods } from "@/lib/db/queries";
import type { PaymentMethod } from "@/lib/db/types";
import { PageHeader } from "@/components/page-header";
import { todayIso } from "@/components/format";
import { ConfirmButton } from "@/components/form-bits";
import { archivePaymentMethodAction } from "../../actions";
import { PaymentMethodForm } from "./payment-method-form";
import { ShareSwitch } from "./share-switch";
import Link from "next/link";

export const metadata = { title: "결제수단 · 우리집 가계부" };

const KIND_LABEL: Record<PaymentMethod["kind"], string> = { card: "카드", account: "통장", cash: "현금" };

export default async function PaymentMethodsPage({ searchParams }: { searchParams: Promise<{ edit?: string; error?: string }> }) {
  const { edit, error } = await searchParams;
  const { db, user, ledger, members } = await getAppContext();
  const [{ data }, { count: empty }, shares] = await Promise.all([
    listPaymentMethods(db, ledger.id),
    db.from("transactions").select("id", { count: "exact", head: true }).eq("ledger_id", ledger.id).eq("type", "expense").is("payment_method_id", null).lte("occurred_on", todayIso()),
    listImportShares(db, user.id),
  ]);
  const methods = ((data ?? []) as PaymentMethod[]).filter((m) => !m.archived_at);
  const others = members.filter((m) => m.userId !== user.id);
  const editing = methods.find((m) => m.id === edit);

  return (
    <>
      <PageHeader title="결제수단" back="/settings?group=money" />
      <p className="mb-4 px-1 text-sm text-muted">
        거래에 어떤 카드·통장을 썼는지 표시해요. <b className="text-ink">알림 키워드</b>를 넣으면 가져온 알림에서 자동으로 알아봐요.
      </p>
      {error === "archive" && (
        <p role="alert" className="mb-3 rounded-xl border border-line bg-surface p-3 text-sm text-expense">
          삭제하지 못했어요. 다시 시도해주세요.
        </p>
      )}

      {error === "share" && (
        <p role="alert" className="mb-3 rounded-xl border border-line bg-surface p-3 text-sm text-expense">
          알림 함께 보기를 바꾸지 못했어요. 다시 시도해주세요.
        </p>
      )}

      {methods.length > 0 && !!empty && (
        <Link href="/settings/payment-methods/fill" className="mb-4 flex items-center justify-between rounded-2xl border border-line bg-surface px-4 py-3 text-sm">
          <span>결제수단이 빈 지출 {empty}건</span>
          <span className="font-semibold text-accent">한꺼번에 채우기</span>
        </Link>
      )}

      {methods.length > 0 && (
        <ul className="mb-6 divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
          {methods.map((m) => (
            <li key={m.id} className="px-4 py-3">
              <div className="flex items-center gap-3">
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{m.name}</span>
                <span className="block truncate text-xs text-muted">
                  {KIND_LABEL[m.kind]}
                  {m.owner_id ? ` · ${memberName(members, m.owner_id, user.id)}` : " · 공용"}
                  {m.billing_day ? ` · ${m.billing_day === 31 ? "말일" : `${m.billing_day}일`} 결제` : ""}
                  {m.keywords.length > 0 ? ` · 키워드 ${m.keywords.join(", ")}` : ""}
                </span>
              </span>
              <Link href={`/settings/payment-methods?edit=${m.id}`} className="text-sm text-accent">
                수정
              </Link>
              <form action={archivePaymentMethodAction}>
                <input type="hidden" name="id" value={m.id} />
                <ConfirmButton message={`‘${m.name}’을(를) 목록에서 지울까요? 기존 거래의 표시는 그대로 남아요.`}>삭제</ConfirmButton>
              </form>
              </div>
              {others.length > 0 && m.kind !== "cash" && <ShareSwitch id={m.id} name={m.name} on={shares.has(m.id)} />}
            </li>
          ))}
        </ul>
      )}
      {others.length > 0 && methods.some((m) => m.kind !== "cash") && (
        <p className="-mt-4 mb-6 px-1 text-xs text-muted">
          <b className="text-ink">알림 함께 보기</b>를 켜면 내 폰에 온 그 카드의 결제 알림이 {others.length === 1 ? `${others[0].name}님` : "함께 쓰는 사람"}의 확인 대기에도 바로 보여요. 지금 대기 중인 결제도 함께 바뀌어요. 알림 원문에 적힌 잔액도 보이고, 입금과 결제 취소 알림은 나만 봐요.
        </p>
      )}

      <section className="rounded-2xl border border-line bg-surface p-4">
        <h2 className="mb-3 font-semibold">{editing ? `‘${editing.name}’ 수정` : "결제수단 추가"}</h2>
        <PaymentMethodForm key={editing?.id ?? `new-${methods.length}`} method={editing} meId={user.id} />
      </section>
    </>
  );
}
