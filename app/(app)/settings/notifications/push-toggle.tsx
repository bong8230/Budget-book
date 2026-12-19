"use client";

import { useEffect, useState } from "react";
import { currentEndpoint, isPushRegistered, PushError, registerPush, rememberPushOff, unregisterPush, waitForPush, withTimeout } from "@/lib/push/client";
import { appVersion } from "@/lib/changelog";
import { reportPushAction, sendTestPushAction } from "./test-action";

type Status = "loading" | "unsupported" | "needs-install" | "denied" | "off" | "on";
type Busy = "on" | "off" | "test" | null;

function isIos() {
  return /iPhone|iPad|iPod/.test(navigator.userAgent);
}

function isStandalone() {
  return window.matchMedia("(display-mode: standalone)").matches || ("standalone" in navigator && (navigator as { standalone?: boolean }).standalone === true);
}

function isSamsung() {
  return /SamsungBrowser/.test(navigator.userAgent);
}

/** 삼성 인터넷으로 설치한 앱에서 허용 요청에 끝내 답이 없는 일이 있다 (2026-12 실제 폰에서 확인) */
const SAMSUNG_GUIDE = "삼성 인터넷이 알림 허용 요청에 답하지 않아요. 크롬에서 가계부를 열고 메뉴(⋮) → 홈 화면에 추가로 설치한 앱에서 켜주세요.";

function allowGuide() {
  if (isSamsung()) return "삼성 인터넷 설정의 사이트 권한에서 이 앱의 알림을 허용해주세요. 그래도 안 되면 크롬에서 가계부를 열고 메뉴(⋮) → 홈 화면에 추가로 설치한 앱에서 켜주세요.";
  if (isIos()) return "아이폰 설정 → 알림 → 가계부에서 ‘알림 허용’을 켜고 돌아오세요.";
  if (/Android/.test(navigator.userAgent)) {
    return "홈 화면의 앱 아이콘을 길게 눌러 앱 정보(ⓘ) → 알림을 켜고 돌아오세요. 그래도 안 되면 크롬 → 설정 → 사이트 설정 → 알림에서 이 앱을 허용해주세요.";
  }
  return "주소창 왼쪽 아이콘을 눌러 알림을 ‘허용’으로 바꿔주세요.";
}

async function readStatus(): Promise<Status> {
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
    // 아이폰은 홈 화면에 추가한 앱에서만 웹 푸시가 된다
    return isIos() && !isStandalone() ? "needs-install" : "unsupported";
  }
  if (Notification.permission === "denied") return "denied";
  const registered = await withTimeout(isPushRegistered(), 8_000, new PushError("", "STATE")).catch(() => false);
  // null은 기기에는 구독이 있는데 서버 확인만 실패한 것이다. 꺼짐으로 보이면 멀쩡한 등록을 다시 만들게 된다
  return registered === false ? "off" : "on";
}

function report(code: string) {
  reportPushAction(code).catch(() => {});
}

const STATUS_TEXT: Record<Status, string> = {
  loading: "확인 중",
  unsupported: "이 브라우저는 지원 안 함",
  "needs-install": "홈 화면에 추가 필요",
  denied: "알림 차단됨",
  off: "이 기기는 등록 안 됨",
  on: "이 기기 등록됨",
};

export function PushToggle({ ledgerId }: { ledgerId: string }) {
  const [status, setStatus] = useState<Status>("loading");
  const [busy, setBusy] = useState<Busy>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    let alive = true;
    const read = () => readStatus().then((next) => {
        if (!alive) return;
        setStatus(next);
        report(`open:${next}`);
      });
    read();
    // 휴대폰 설정에서 권한을 바꾸고 돌아오면 바로 반영한다
    const onVisible = () => {
      if (document.visibilityState === "visible" && "Notification" in window) {
        setStatus((now) => {
          if (Notification.permission === "denied") return "denied";
          return now === "denied" ? "off" : now;
        });
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      alive = false;
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  // 처리 중에 여러 번 눌러 같은 기기가 중복 등록되지 않게 한다
  async function run(kind: Exclude<Busy, null>, work: () => Promise<void>) {
    if (busy) return;
    setBusy(kind);
    setMessage(null);
    try {
      await work();
    } catch (e) {
      const known = e instanceof PushError;
      report(`${kind}:${known ? e.code : ((e as Error)?.name ?? "?")}`);
      setMessage({ ok: false, text: known ? `${e.message} (오류 ${e.code})` : "알림 설정을 바꾸지 못했어요. 다시 시도해주세요." });
    } finally {
      setBusy(null);
    }
  }

  /** 켜졌으면 true. 권한을 받지 못하면 이유를 보여 준다 */
  async function enable(): Promise<boolean> {
    // 아이폰은 누른 직후에만 허용 창을 띄울 수 있어 다른 일보다 먼저 묻는다
    const noAnswer = new PushError(`알림 허용 창에 응답이 없어요. 창이 보이지 않았다면 직접 허용해주세요. ${allowGuide()}`, "PERM-TIMEOUT");
    let permission: NotificationPermission;
    try {
      permission = Notification.permission === "granted" ? "granted" : await withTimeout(Notification.requestPermission(), isSamsung() ? 12_000 : 60_000, noAnswer);
    } catch (e) {
      if (e !== noAnswer || !isSamsung()) throw e;
      // 허용 요청이 답하지 않아도 구독은 될 수 있어 바로 등록해 본다
      const state = Notification.permission;
      try {
        await registerPush(ledgerId);
      } catch (failure) {
        // 구독까지 됐고 서버 저장만 실패했으면 브라우저 문제가 아니다
        if (failure instanceof PushError && failure.code.startsWith("SAVE")) throw failure;
        throw new PushError(SAMSUNG_GUIDE, `PERM-HANG-${state}-${failure instanceof PushError ? failure.code : "?"}`);
      }
      report(`on:PERM-HANG-${state}-OK`);
      rememberPushOff(false);
      setStatus("on");
      return true;
    }
    if (permission === "denied") {
      setStatus("denied");
      report("on:PERM-DENIED");
      return false;
    }
    if (permission !== "granted") throw new PushError(`알림이 아직 허용되지 않았어요. 다시 눌러 ‘허용’을 선택해주세요. 창이 뜨지 않으면 직접 허용해주세요. ${allowGuide()}`, "PERM");
    try {
      await registerPush(ledgerId);
    } catch (e) {
      setStatus("off");
      throw e;
    }
    rememberPushOff(false);
    setStatus("on");
    return true;
  }

  async function disable() {
    rememberPushOff(true);
    await unregisterPush();
    setStatus("off");
  }

  async function test() {
    if (status !== "on" && !(await enable())) return;
    for (let attempt = 0; attempt < 2; attempt++) {
      const endpoint = await currentEndpoint();
      if (endpoint) {
        const id = crypto.randomUUID();
        const arrival = waitForPush(id, 20_000);
        const result = await withTimeout(sendTestPushAction(endpoint, id), 20_000, new PushError("", "SEND")).catch(() => "failed" as const);
        if (result === "failed") throw new PushError("서버에서 알림을 보내지 못했어요. 잠시 후 다시 시도해주세요.", "SEND");
        if (result === "sent") {
          const arrived = await arrival;
          report(arrived ? "test:OK" : "test:ARRIVE");
          setMessage(
            arrived
              ? { ok: true, text: `이 기기에 도착했어요. 화면에 뜨지 않았다면 휴대폰 설정에서 이 앱의 알림과 방해 금지 모드를 확인해주세요.` }
              : { ok: false, text: "보냈지만 아직 이 기기에 도착하지 않았어요. 인터넷 연결과 절전 모드를 확인하고 다시 시도해주세요. (오류 ARRIVE)" },
          );
          return;
        }
      }
      // 등록이 만료됐으면 새로 등록하고 한 번 더 보낸다
      setStatus("off");
      if (attempt === 0) {
        await registerPush(ledgerId);
        setStatus("on");
      }
    }
    throw new PushError("이 기기의 알림 등록이 바로 끊겼어요. 앱을 완전히 닫았다가 다시 열고 시도해주세요.", "GONE");
  }

  const usable = status === "on" || status === "off";
  const progress = busy === "on" ? "켜는 중이에요. 허용할지 묻는 창이 뜨면 ‘허용’을 눌러주세요." : busy === "off" ? "끄는 중이에요." : busy === "test" ? "시험 알림을 보내고 도착을 기다리는 중이에요." : null;

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm">배우자가 내역을 입력하거나 확인 대기 내역이 쌓이면 알려드려요.</p>
        {usable && (
          <button
            type="button"
            role="switch"
            aria-checked={status === "on"}
            aria-label="푸시 알림"
            aria-busy={busy !== null}
            disabled={busy !== null}
            onClick={() => (status === "on" ? run("off", disable) : run("on", async () => void (await enable())))}
            className={`relative h-7 w-12 shrink-0 rounded-full transition disabled:opacity-50 ${status === "on" ? "bg-accent" : "bg-line"}`}
          >
            <span className={`absolute top-0.5 size-6 rounded-full bg-white shadow transition-all ${status === "on" ? "left-5.5" : "left-0.5"}`} />
          </button>
        )}
      </div>
      {status === "needs-install" && (
        <p className="text-sm text-muted">아이폰은 Safari의 공유 버튼 → ‘홈 화면에 추가’로 설치한 뒤, 설치한 앱에서 알림을 켤 수 있어요.</p>
      )}
      {status === "unsupported" && <p className="text-sm text-muted">이 브라우저는 알림을 지원하지 않아요. 안드로이드는 크롬에서 열어 홈 화면에 추가해주세요.</p>}
      {status === "denied" && <p className="text-sm text-expense">이 앱의 알림이 차단돼 있어요. {allowGuide()}</p>}
      {usable && (
        <button type="button" disabled={busy !== null} onClick={() => run("test", test)} className="mt-2 h-11 w-full rounded-xl border border-line font-semibold disabled:opacity-50">
          {status === "on" ? "시험 알림 보내기" : "알림 켜고 시험 알림 보내기"}
        </button>
      )}
      <div role="status" className="text-sm">
        {progress ? <p className="text-muted">{progress}</p> : message && <p className={message.ok ? "text-muted" : "text-expense"}>{message.text}</p>}
      </div>
      <p className="text-xs text-muted">
        상태: {STATUS_TEXT[status]} (앱 {appVersion})
      </p>
    </div>
  );
}
