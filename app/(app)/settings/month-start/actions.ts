"use server";

import { revalidatePath } from "next/cache";
import { getAppContext } from "@/app/_lib/context";
import { setMonthStartDay } from "@/lib/db/queries";
import { MAX_MONTH_START_DAY } from "@/lib/period";

export async function setMonthStartDayAction(_: { error?: string } | undefined, formData: FormData): Promise<{ error?: string }> {
  const day = Number(formData.get("day"));
  if (!Number.isInteger(day) || day < 1 || day > MAX_MONTH_START_DAY) return { error: "시작일을 확인해주세요" };
  const { db, ledger } = await getAppContext();
  const { error } = await setMonthStartDay(db, ledger.id, day);
  if (error) return { error: "저장하지 못했어요. 다시 시도해주세요." };
  revalidatePath("/", "layout");
  return {};
}
