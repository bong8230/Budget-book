"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getAppContext } from "@/app/_lib/context";

async function changeTrash(operation: "restore_transaction" | "purge_transaction", form: FormData) {
  const id = form.get("id");
  if (typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id)) redirect("/settings/trash?result=missing");

  const { db } = await getAppContext();
  const { error } = await db.rpc(operation, { id });
  if (error) {
    if (error.code === "PT409") redirect("/settings/trash?result=conflict");
    if (error.message === "Trash entry unavailable") redirect("/settings/trash?result=missing");
    redirect("/settings/trash?result=failed");
  }
  revalidatePath("/", "layout");
  redirect(operation === "restore_transaction" ? "/settings/trash?result=restored" : "/settings/trash?result=purged");
}

export async function restoreAction(form: FormData) {
  await changeTrash("restore_transaction", form);
}

export async function purgeAction(form: FormData) {
  await changeTrash("purge_transaction", form);
}
