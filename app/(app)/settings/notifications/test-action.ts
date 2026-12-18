"use server";

import { getAppContext } from "@/app/_lib/context";
import { notifyUsers } from "@/lib/push/notify";

/** 본인이 등록한 기기로만 시험 알림을 보낸다 */
export async function sendTestPushAction(): Promise<{ ok: boolean; message: string }> {
  const { user, ledger } = await getAppContext();
  const { attempted, failed } = await notifyUsers(ledger.id, [user.id], {
    title: "시험 알림",
    body: "알림이 잘 도착했어요.",
    url: "/settings/notifications",
  });
  if (failed > 0 && failed >= attempted) return { ok: false, message: "서버에서 알림을 보내지 못했어요. 잠시 후 다시 시도해주세요." };
  if (attempted === 0) return { ok: false, message: "등록된 기기가 없어요. 알림을 껐다가 다시 켜주세요." };
  return { ok: true, message: "보냈어요. 몇 초 안에 오지 않으면 알림을 껐다가 다시 켜고, 휴대폰 설정에서 이 앱의 알림이 허용돼 있는지 확인해주세요." };
}
