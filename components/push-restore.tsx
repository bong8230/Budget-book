"use client";

import { useEffect } from "react";
import { restorePush } from "@/lib/push/client";

/** 앱을 열 때 알림 등록이 끊겼는지 확인한다. 설정의 알림 화면에서는 직접 켜고 끄는 것과 겹치지 않게 쉰다 */
export function PushRestore({ ledgerId }: { ledgerId: string }) {
  useEffect(() => {
    if (window.location.pathname === "/settings/notifications") return;
    restorePush(ledgerId).catch(() => {});
  }, [ledgerId]);
  return null;
}
