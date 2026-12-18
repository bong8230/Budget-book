"use server";

import { getAppContext } from "@/app/_lib/context";
import { notifyUsers } from "@/lib/push/notify";

/** sent: 발송함, gone: 이 기기의 등록이 없거나 만료됨, failed: 서버가 보내지 못함 */
export type TestPushResult = "sent" | "gone" | "failed";

/** 본인이 등록한 기기 중 지금 쓰는 기기로만 시험 알림을 보낸다 */
export async function sendTestPushAction(endpoint: string, id: string): Promise<TestPushResult> {
  if (typeof endpoint !== "string" || typeof id !== "string" || id.length > 64) return "failed";
  const { user, ledger } = await getAppContext();
  const { attempted, failed, expired } = await notifyUsers(
    ledger.id,
    [user.id],
    { title: "시험 알림", body: "알림이 잘 도착했어요.", url: "/settings/notifications", id },
    endpoint,
  );
  if (failed > 0) return "failed";
  return attempted === 0 || expired > 0 ? "gone" : "sent";
}
