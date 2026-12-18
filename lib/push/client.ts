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

/** 어느 단계에서 막혔는지 화면에 보여 주기 위한 오류 */
export class PushError extends Error {
  constructor(
    message: string,
    readonly code: string,
  ) {
    super(message);
  }
}

/** 브라우저가 끝내 답하지 않는 경우가 있어 모든 단계에 시간 제한을 둔다 */
export function withTimeout<T>(work: Promise<T>, ms: number, error: PushError): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(error), ms);
    work.then(resolve, reject).finally(() => clearTimeout(timer));
  });
}

function saveSubscription(method: "POST" | "DELETE", body: unknown) {
  return fetch("/api/push/subscribe", {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });
}

/** 새로 구독해서 서버에 등록한다. 알림 권한이 있어야 한다. 실패하면 PushError */
export async function registerPush(ledgerId: string): Promise<void> {
  const key = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  if (!key) throw new PushError("앱에 알림 설정이 빠져 있어요.", "KEY");

  const notReady = new PushError("앱의 알림 기능이 준비되지 않았어요. 앱을 완전히 닫았다가 다시 열어주세요.", "SW");
  const reg = await withTimeout(
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).then(() => navigator.serviceWorker.ready),
    15_000,
    notReady,
  ).catch(() => {
    throw notReady;
  });

  let oldEndpoint: string | undefined;
  const subscribe = async () => {
    const old = await reg.pushManager.getSubscription();
    oldEndpoint = old?.endpoint;
    // 이전 계정이 남겼거나 만료된 구독은 버리고 새로 만든다 (엔드포인트가 바뀌어 이전 계정 행과 섞이지 않음)
    await old?.unsubscribe();
    return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(key) });
  };
  const sub = await withTimeout(subscribe(), 25_000, new PushError("알림 서버가 응답하지 않아요. 인터넷 연결을 확인하고 다시 시도해주세요.", "SUB-TIMEOUT")).catch((e) => {
    if (e instanceof PushError) throw e;
    throw new PushError("이 기기를 알림 서버에 등록하지 못했어요. 인터넷 연결을 확인하고 다시 시도해주세요.", `SUB-${(e as Error)?.name ?? "?"}`);
  });

  const res = await saveSubscription("POST", { ledgerId, subscription: sub.toJSON() }).catch(() => null);
  if (!res?.ok) {
    await sub.unsubscribe().catch(() => {});
    throw new PushError("기기 등록을 저장하지 못했어요. 다시 시도해주세요.", `SAVE-${res?.status ?? "NET"}`);
  }
  // 방금 버린 구독의 행이 서버에 남지 않게 한다. 실패해도 다음 발송 때 정리된다
  if (oldEndpoint && oldEndpoint !== sub.endpoint) await saveSubscription("DELETE", { endpoint: oldEndpoint }).catch(() => {});
}

/** 이 기기의 구독을 끊고 서버에서도 지운다 */
export async function unregisterPush(): Promise<void> {
  const drop = async () => {
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = await reg?.pushManager.getSubscription();
    // 구독을 먼저 끊으면 서버에서 지우지 못해도 이 기기로는 오지 않는다
    await sub?.unsubscribe();
    return sub?.endpoint;
  };
  const endpoint = await withTimeout(drop(), 15_000, new PushError("알림을 끄지 못했어요. 앱을 완전히 닫았다가 다시 열고 시도해주세요.", "UNSUB"));
  if (endpoint) await saveSubscription("DELETE", { endpoint }).catch(() => {});
}

/** 이 기기의 구독 주소 */
export async function currentEndpoint(): Promise<string | null> {
  const read = async () => {
    const reg = await navigator.serviceWorker.getRegistration();
    return (await reg?.pushManager.getSubscription())?.endpoint ?? null;
  };
  return withTimeout(read(), 10_000, new PushError("이 기기의 알림 상태를 읽지 못했어요. 앱을 완전히 닫았다가 다시 열어주세요.", "STATE"));
}

/** 이 id의 알림을 서비스 워커가 받으면 true, 시간 안에 안 오면 false */
export function waitForPush(id: string, ms: number): Promise<boolean> {
  return new Promise((resolve) => {
    const finish = (ok: boolean) => {
      clearTimeout(timer);
      navigator.serviceWorker.removeEventListener("message", listen);
      resolve(ok);
    };
    const listen = (event: MessageEvent) => {
      if (event.data?.type === "push-received" && event.data.id === id) finish(true);
    };
    const timer = setTimeout(() => finish(false), ms);
    navigator.serviceWorker.addEventListener("message", listen);
    navigator.serviceWorker.startMessages();
  });
}

/** 알림을 켰던 기기의 구독이 만료돼 서버에서 지워졌으면 조용히 다시 등록한다 */
export async function restorePush(ledgerId: string): Promise<void> {
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return;
  if (Notification.permission !== "granted" || localStorage.getItem(OFF_KEY)) return;
  if ((await isPushRegistered()) === false) await registerPush(ledgerId);
}
