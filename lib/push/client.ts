import { createClient } from "@/lib/db/client";

/** 사용자가 이 기기에서 알림을 직접 껐다는 표시. 있으면 자동으로 다시 켜지 않는다 */
const OFF_KEY = "push-off";

function urlBase64ToUint8Array(base64: string) {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

export function rememberPushOff(off: boolean) {
  try {
    if (off) localStorage.setItem(OFF_KEY, "1");
    else localStorage.removeItem(OFF_KEY);
  } catch {
    // 저장소를 못 쓰는 브라우저에서는 기억하지 않는다
  }
}

/** 이 기기가 지금 로그인한 계정으로 서버에 등록돼 있는지. 확인하지 못하면 null */
export async function isPushRegistered(): Promise<boolean | null> {
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return false;
  // RLS: 본인 행만 보인다
  const { data, error } = await createClient().from("push_subscriptions").select("id").eq("endpoint", sub.endpoint).maybeSingle();
  return error ? null : Boolean(data);
}

/** 새로 구독해서 서버에 등록한다. 알림 권한이 있어야 한다 */
export async function registerPush(ledgerId: string): Promise<boolean> {
  const key = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  if (!key) return false;
  const reg = (await navigator.serviceWorker.getRegistration()) ?? (await navigator.serviceWorker.register("/sw.js"));
  await navigator.serviceWorker.ready;
  // 이전 계정이 남겼거나 만료된 구독은 버리고 새로 만든다 (엔드포인트가 바뀌어 이전 계정 행과 섞이지 않음)
  await (await reg.pushManager.getSubscription())?.unsubscribe();
  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(key) });
  const res = await fetch("/api/push/subscribe", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ledgerId, subscription: sub.toJSON() }),
  });
  if (!res.ok) await sub.unsubscribe();
  return res.ok;
}

/** 알림을 켰던 기기의 구독이 만료돼 서버에서 지워졌으면 조용히 다시 등록한다 */
export async function restorePush(ledgerId: string): Promise<void> {
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return;
  if (Notification.permission !== "granted" || localStorage.getItem(OFF_KEY)) return;
  if ((await isPushRegistered()) === false) await registerPush(ledgerId);
}
