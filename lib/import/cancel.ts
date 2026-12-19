import { normalizeMerchant } from "@/lib/categorize/dictionary";

type Payment = { id: string; amount: number; merchant: string | null; title?: string | null; memo?: string | null; payment_method_id: string | null; occurred_on?: string | null };
type Cancel = Pick<Payment, "amount" | "merchant" | "payment_method_id" | "occurred_on">;

export const isCancellation = (text: string | null | undefined) => /취소/.test(text ?? "");

/** 취소 알림의 원래 결제 후보. 금액이 같고 가게와 결제수단이 어긋나지 않는 것만, 가게까지 같은 것이 있으면 그것만 */
export function cancelCandidates<T extends Payment>(cancel: Cancel, payments: T[], limit = 3): T[] {
  const shop = normalizeMerchant(cancel.merchant ?? "");
  const same = (value: string | null | undefined) => {
    const name = normalizeMerchant(value ?? "");
    return shop.length >= 2 && name.length >= 2 && (name.includes(shop) || shop.includes(name));
  };
  const possible = payments.filter(
    (p) =>
      Number(p.amount) === Number(cancel.amount) &&
      // 취소한 뒤에 한 결제는 원래 결제가 아니다
      (!cancel.occurred_on || !p.occurred_on || p.occurred_on <= cancel.occurred_on) &&
      (!cancel.payment_method_id || !p.payment_method_id || p.payment_method_id === cancel.payment_method_id),
  );
  const exact = possible.filter((p) => same(p.merchant) || same(p.title) || same(p.memo));
  if (exact.length) return exact.slice(0, limit);
  // 가게 이름을 둘 다 아는데 다르면 다른 결제다
  return possible.filter((p) => !shop || !p.merchant).slice(0, limit);
}
