"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { getAppContext } from "@/app/_lib/context";
import { formatWon } from "@/components/format";
import { addComment } from "@/lib/db/comments";
import { listCategories, updateTransaction } from "@/lib/db/queries";
import type { Transaction } from "@/lib/db/types";
import { notifyLedger } from "@/lib/push/notify";
import { entryParts } from "@/lib/report/memo-parts";

export type CommentState = { ok: boolean; message: string } | undefined;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const clean = (value: FormDataEntryValue | null) => (typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "");

/**
 * 댓글을 남기고 상대방에게 알린다. 답하기에서는 지출내역과 카테고리도 같이 저장한다.
 * 한마디를 안 쓰면 채운 내용을 답으로 남긴다.
 */
export async function commentAction(_prev: CommentState, formData: FormData): Promise<CommentState> {
  const id = clean(formData.get("id"));
  if (!UUID.test(id)) return { ok: false, message: "잘못된 요청이에요." };
  const { db, user, ledger, members } = await getAppContext();
  const { data: tx } = await db.from("transactions").select("*").eq("id", id).eq("ledger_id", ledger.id).maybeSingle<Transaction>();
  if (!tx) return { ok: false, message: "내역을 찾을 수 없어요. 지워졌을 수 있어요." };

  let body = clean(formData.get("body"));
  if (body.length > 200) return { ok: false, message: "200자까지 쓸 수 있어요." };
  const before = entryParts(tx).title;
  let title = before;
  let saved = false;
  const answering = formData.get("answer") === "1";
  if (answering) {
    // 화면을 연 뒤 상대방이 고친 값을 덮어쓰지 않도록, 이 화면에서 바꾼 칸만 저장한다
    const typed = clean(formData.get("title")).replaceAll(" · ", " ").slice(0, 200);
    if (typed && typed !== clean(formData.get("shownTitle"))) title = typed;
    const picked = clean(formData.get("categoryId"));
    const asked = picked !== clean(formData.get("shownCategoryId")) ? picked : "";
    const { data: categories } = await listCategories(db, ledger.id);
    const category = (categories ?? []).find((c) => c.id === asked && c.type === tx.type);
    const changes = { ...(title !== before ? { title } : {}), ...(category && category.id !== tx.category_id ? { category_id: category.id } : {}) };
    body ||= [title !== before ? title : "", "category_id" in changes ? category!.name : ""].filter(Boolean).join(", ").slice(0, 200);
    if (!body) return { ok: false, message: "지출내역이나 카테고리를 고치거나 한마디를 적어주세요." };
    if (Object.keys(changes).length) {
      const { error } = await updateTransaction(db, id, changes);
      if (error) return { ok: false, message: "저장하지 못했어요. 다시 시도해주세요." };
      saved = true;
      revalidatePath("/", "layout");
    }
  }
  if (!body) return { ok: false, message: "물어볼 내용을 적어주세요." };

  const { error } = await addComment(db, id, body);
  if (error) return { ok: false, message: (saved ? "내역은 고쳤지만 답은 남기지 못했어요. " : "") + (error.message.includes("RATE_LIMIT") ? "너무 자주 남겼어요. 잠시 뒤에 다시 해주세요." : "댓글을 남기지 못했어요. 다시 시도해주세요.") };
  revalidatePath("/", "layout");

  const me = members.find((m) => m.userId === user.id)?.name ?? "배우자";
  after(() =>
    notifyLedger(ledger.id, user.id, {
      title: answering ? `${me}님이 답했어요` : `${me}님이 물어봤어요`,
      body: `${title || "내역"} ${formatWon(Number(tx.amount))}: ${body}`,
      url: `/transactions/${id}/comments`,
    }).catch(() => {}),
  );
  return { ok: true, message: answering ? "저장하고 답했어요." : "댓글을 남겼어요." };
}
