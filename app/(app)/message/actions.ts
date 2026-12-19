"use server";

import { revalidatePath } from "next/cache";
import { getAppContext } from "@/app/_lib/context";
import { sendMessage } from "@/lib/db/messages";
import { notifyUsers } from "@/lib/push/notify";

/** saved: 메시지가 남았으니 같은 글을 다시 보내지 않게 입력칸을 비운다. 알림까지 갔으면 ok */
export type MessageState = { ok: boolean; saved?: boolean; message: string } | undefined;

/** 같은 가계부의 다른 사람에게 메시지를 남기고 휴대폰 알림으로 알린다 */
export async function sendMessageAction(_prev: MessageState, formData: FormData): Promise<MessageState> {
  const raw = formData.get("body");
  const body = typeof raw === "string" ? raw.replace(/\s+/g, " ").trim() : "";
  if (!body) return { ok: false, message: "보낼 내용을 적어주세요." };
  if (body.length > 100) return { ok: false, message: "100자까지 보낼 수 있어요." };

  const { db, user, ledger, members } = await getAppContext();
  const others = members.filter((m) => m.userId !== user.id);
  if (others.length === 0) return { ok: false, message: "가계부를 함께 쓰는 사람이 아직 없어요." };

  const { error } = await sendMessage(db, ledger.id, body);
  if (error) {
    return { ok: false, message: error.message.includes("RATE_LIMIT") ? "너무 자주 보냈어요. 1분 뒤에 다시 보내주세요." : "보내지 못했어요. 다시 시도해주세요." };
  }
  revalidatePath("/message");

  const me = members.find((m) => m.userId === user.id)?.name ?? "배우자";
  const { attempted, failed, expired } = await notifyUsers(
    ledger.id,
    others.map((m) => m.userId),
    { title: `${me}님의 메시지`, body, url: "/message" },
  ).catch(() => ({ attempted: 0, failed: 1, expired: 0 }));
  // 기기 하나라도 접수되면 보낸 것으로 본다
  if (attempted - failed - expired > 0) return { ok: true, saved: true, message: "보냈어요." };
  return {
    ok: false,
    saved: true,
    message: failed > 0 ? "메시지는 남겼지만 휴대폰 알림은 보내지 못했어요." : "메시지는 남겼지만, 알림을 받을 수 있는 기기가 없어 휴대폰에는 울리지 않아요. 받는 사람이 설정에서 알림을 켜야 해요.",
  };
}
