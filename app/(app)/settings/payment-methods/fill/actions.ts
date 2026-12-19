"use server";

import { revalidatePath } from "next/cache";
import { getAppContext } from "@/app/_lib/context";
import { listPaymentMethods } from "@/lib/db/queries";

export type FillState = { ok: boolean; message: string } | undefined;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** 결제수단이 비어 있는 지출만 채운다. 그사이 배우자가 정한 내역은 덮어쓰지 않는다 */
export async function fillPaymentMethodAction(_prev: FillState, formData: FormData): Promise<FillState> {
  const methodId = String(formData.get("methodId") ?? "");
  const ids = [...new Set(formData.getAll("ids").map(String))];
  if (!UUID.test(methodId)) return { ok: false, message: "결제수단을 골라주세요." };
  if (!ids.length || ids.length > 500 || !ids.every((id) => UUID.test(id))) return { ok: false, message: "채울 내역을 골라주세요." };
  const { db, ledger } = await getAppContext();
  const { data: methods } = await listPaymentMethods(db, ledger.id);
  if (!methods?.some((m) => m.id === methodId)) return { ok: false, message: "삭제된 결제수단이에요. 화면을 새로 열어주세요." };
  let filled = 0;
  // 주소 길이 제한 때문에 나눠서 보낸다
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await db
      .from("transactions")
      .update({ payment_method_id: methodId })
      .eq("ledger_id", ledger.id)
      .eq("type", "expense")
      .is("payment_method_id", null)
      .in("id", ids.slice(i, i + 100))
      .select("id");
    if (error) {
      revalidatePath("/", "layout");
      return { ok: false, message: filled ? `${filled}건만 채웠어요. 나머지는 다시 시도해주세요.` : "채우지 못했어요. 다시 시도해주세요." };
    }
    filled += data?.length ?? 0;
  }
  revalidatePath("/", "layout");
  return { ok: true, message: `${filled}건을 채웠어요.` };
}
