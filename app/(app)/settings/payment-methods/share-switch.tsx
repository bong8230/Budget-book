"use client";

import { useOptimistic } from "react";
import { toggleImportSharingAction } from "../../actions";

/** 이 결제수단의 알림을 함께 볼지 바로 켜고 끈다 */
export function ShareSwitch({ id, name, on }: { id: string; name: string; on: boolean }) {
  const [shown, setShown] = useOptimistic(on);
  return (
    <form
      action={async (formData) => {
        setShown(formData.get("share") === "on");
        await toggleImportSharingAction(formData);
      }}
    >
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="share" value={shown ? "off" : "on"} />
      <button type="submit" role="switch" aria-checked={shown} aria-label={`${name} 알림 함께 보기`} className="flex min-h-11 w-full items-center justify-between gap-3 text-sm">
        <span className={shown ? "font-semibold text-accent" : "text-muted"}>알림 함께 보기</span>
        <span aria-hidden className={`flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors ${shown ? "bg-accent" : "bg-line"}`}>
          <span className={`size-5 rounded-full bg-white shadow-sm transition-transform motion-reduce:transition-none ${shown ? "translate-x-5" : ""}`} />
        </span>
      </button>
    </form>
  );
}
