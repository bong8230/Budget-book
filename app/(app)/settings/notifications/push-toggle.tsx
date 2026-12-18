"use client";

import { useEffect, useState, useTransition } from "react";
import { isPushRegistered, registerPush, rememberPushOff } from "@/lib/push/client";
import { sendTestPushAction } from "./test-action";

type Status = "loading" | "unsupported" | "needs-install" | "denied" | "off" | "on";

function isIos() {
  return /iPhone|iPad|iPod/.test(navigator.userAgent);
}

function isStandalone() {
  return window.matchMedia("(display-mode: standalone)").matches || ("standalone" in navigator && (navigator as { standalone?: boolean }).standalone === true);
}

export function PushToggle({ ledgerId }: { ledgerId: string }) {
  const [status, setStatus] = useState<Status>("loading");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [testing, startTest] = useTransition();
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);

  // 처리 중에 여러 번 눌러 같은 기기가 중복 등록되지 않게 한다
  async function toggle() {
    if (busy) return;
    setBusy(true);
    setTestResult(null);
    try {
      await (status === "on" ? disable() : enable());
    } catch {
      setError("알림 설정을 바꾸지 못했어요. 다시 시도해주세요.");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    (async () => {
      if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
        // 아이폰은 홈 화면에 추가한 앱에서만 웹 푸시가 된다
        return setStatus(isIos() && !isStandalone() ? "needs-install" : "unsupported");
      }
      if (Notification.permission === "denied") return setStatus("denied");
      setStatus((await isPushRegistered()) ? "on" : "off");
    })();
  }, []);

  async function enable() {
    setError(null);
    const permission = await Notification.requestPermission();
    if (permission !== "granted") return setStatus(permission === "denied" ? "denied" : "off");
    if (!(await registerPush(ledgerId))) return setError("알림을 켜지 못했어요");
    rememberPushOff(false);
    setStatus("on");
  }

  async function disable() {
    rememberPushOff(true);
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = await reg?.pushManager.getSubscription();
    if (sub) {
      await fetch("/api/push/subscribe", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ endpoint: sub.endpoint }),
      });
      await sub.unsubscribe();
    }
    setStatus("off");
  }

  const desc = "배우자가 내역을 입력하거나 확인 대기 내역이 쌓이면 알려드려요.";

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm">{desc}</p>
        {(status === "on" || status === "off") && (
          <button
            type="button"
            role="switch"
            aria-checked={status === "on"}
            aria-label="푸시 알림"
            disabled={busy}
            onClick={toggle}
            className={`relative h-7 w-12 shrink-0 rounded-full transition ${status === "on" ? "bg-accent" : "bg-line"}`}
          >
            <span className={`absolute top-0.5 size-6 rounded-full bg-white shadow transition-all ${status === "on" ? "left-5.5" : "left-0.5"}`} />
          </button>
        )}
      </div>
      {status === "needs-install" && (
        <p className="text-xs text-muted">아이폰은 Safari의 공유 버튼 → ‘홈 화면에 추가’로 설치한 뒤, 설치한 앱에서 알림을 켤 수 있어요.</p>
      )}
      {status === "unsupported" && <p className="text-xs text-muted">이 브라우저는 웹 푸시를 지원하지 않아요.</p>}
      {status === "denied" && <p className="text-xs text-muted">알림 권한이 차단돼 있어요. 기기 설정에서 이 앱의 알림을 허용해주세요.</p>}
      {error && <p className="text-xs text-expense">{error}</p>}
      {status === "on" && (
        <>
          <button
            type="button"
            disabled={testing || busy}
            onClick={() => startTest(async () => setTestResult(await sendTestPushAction().catch(() => ({ ok: false, message: "보내지 못했어요. 다시 시도해주세요." }))))}
            className="mt-2 h-11 w-full rounded-xl border border-line font-semibold disabled:opacity-50"
          >
            {testing ? "보내는 중…" : "시험 알림 보내기"}
          </button>
          {testResult && (
            <p role="status" className={`text-xs ${testResult.ok ? "text-muted" : "text-expense"}`}>
              {testResult.message}
            </p>
          )}
        </>
      )}
    </div>
  );
}
