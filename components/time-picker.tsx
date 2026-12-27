"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { clockValue, parseTimeDigits, timeInputLabels, type TimeInput } from "@/lib/time-input";
import { nowTime } from "./format";

const periods = ["오전", "오후"];
const hours = Array.from({ length: 12 }, (_, i) => String(i || 12));
const minutes = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, "0"));
const control = "min-h-11 min-w-11 rounded-xl px-1 tabular-nums focus-visible:outline-2 focus-visible:outline-accent";
const button = `${control} bg-surface-2 aria-pressed:bg-accent aria-pressed:text-accent-ink`;

function asMinutes(value: string) {
  const [hour, minute] = value.split(":").map(Number);
  return hour * 60 + minute;
}

function label(value: number | null) {
  return value == null ? "모름" : `${periods[Number(value >= 720)]} ${Math.floor(value / 60) % 12 || 12}:${minutes[value % 60]}`;
}

function Wheel({ name, options, index, select }: {
  name: string; options: string[]; index: number; select: (n: number) => void;
}) {
  const column = useRef<HTMLDivElement>(null);
  const initial = useRef(index);
  useLayoutEffect(() => { column.current!.scrollTop = initial.current * 44; }, []);
  const move = (n: number) => {
    const next = Math.min(options.length - 1, Math.max(0, n));
    column.current!.scrollTop = next * 44;
    select(next);
  };
  return (
    <div ref={column} role="spinbutton" tabIndex={0} aria-label={name}
      aria-valuemin={0} aria-valuemax={options.length - 1} aria-valuenow={index} aria-valuetext={options[index]}
      className="relative h-[220px] snap-y snap-mandatory overflow-y-auto overscroll-contain rounded-xl py-[88px] text-center outline-accent focus-visible:outline-2 [scrollbar-width:none]"
      onScroll={(event) => select(Math.min(options.length - 1, Math.max(0, Math.round(event.currentTarget.scrollTop / 44))))}
      onKeyDown={(event) => {
        const dest: Record<string, number> = { ArrowDown: index + 1, ArrowUp: index - 1, Home: 0, End: options.length - 1 };
        if (event.key in dest) { event.preventDefault(); move(dest[event.key]); }
      }}>
      {options.map((option, i) => (
        <div key={option} aria-hidden="true" onClick={() => move(i)}
          className={`h-[44px] cursor-pointer snap-center text-xl leading-[44px] tabular-nums ${i === index ? "font-semibold" : "text-muted"}`}>{option}</div>
      ))}
    </div>
  );
}

export function TimePicker({ value, onChange, mode }: { value: string; onChange: (v: string) => void; mode: TimeInput }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(0);
  const [digits, setDigits] = useState<string | null>(null);
  const [pm, setPm] = useState(false);
  const sheetHistory = useRef(false);
  const result = mode === "digits" && digits !== null ? parseTimeDigits(digits, pm) : draft;
  const invalid = !!digits && result == null;
  const displayed = result ?? draft;

  useEffect(() => {
    function back() {
      if (sheetHistory.current) {
        sheetHistory.current = false;
        dialog.current?.close();
      }
    }
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, []);

  function show() {
    const initial = asMinutes(value || nowTime());
    setDraft(initial);
    setPm(initial >= 720);
    setDigits(!value && mode === "digits" ? "" : null);
    setOpen(true);
    dialog.current!.showModal();
    // 브라우저가 뒤로 가기를 cancel 대신 페이지 이동으로 보내도 입력 폼을 보존한다.
    window.history.pushState({ timePicker: true }, "");
    sheetHistory.current = true;
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      dialog.current!.animate([{ transform: "translateY(100%)" }, { transform: "translateY(0)" }], { duration: 160, easing: "ease-out" });
    }
  }

  function close() {
    if (sheetHistory.current && window.history.state?.timePicker) {
      if (!dialog.current?.open) return;
      dialog.current.close();
      window.history.back();
    } else dialog.current?.close();
  }

  function enter(key: string) {
    if ((digits?.length === 4 || key === "다시") && result !== null && key !== "Backspace") {
      setPm(result >= 720);
    }
    setDigits((prev) => {
      const text = prev ?? "";
      if (key === "다시") return "";
      if (key === "Backspace") return text.slice(0, -1);
      return text.length === 4 ? key : text + key;
    });
  }

  function selectPeriod(next: number) {
    setPm(Boolean(next));
    if (invalid) return;
    setDraft(displayed % 720 + next * 720);
    setDigits(null);
  }

  // 줄 높이는 다른 칸과 맞추고, 위아래로 누를 수 있는 자리만 넓힌다
  const chip = "relative h-8 rounded-full border border-line px-3 text-muted before:absolute before:inset-x-0 before:-inset-y-1.5 active:bg-surface-2";
  return (
    <div className="flex min-h-10 items-center gap-2">
      <span className="mr-auto text-muted">시간</span>
      <input type="hidden" id="occurredTime" name="occurredTime" value={value} />
      <button type="button" className={chip} onClick={() => onChange("")}>모름</button>
      <button type="button" className={chip} onClick={() => onChange(nowTime())}>지금</button>
      <button type="button" aria-haspopup="dialog" aria-label={`시간 변경, ${label(value ? asMinutes(value) : null)}`}
        className="relative h-9 min-w-20 text-right font-semibold tabular-nums before:absolute before:inset-x-0 before:-inset-y-1" onClick={show}>{label(value ? asMinutes(value) : null)}</button>
      <dialog ref={dialog} aria-labelledby="time-sheet-title" onCancel={(event) => { event.preventDefault(); close(); }}
        onClose={() => setOpen(false)} onClick={(event) => { if (event.target === event.currentTarget) close(); }}
        onKeyDown={(event) => {
          if (mode === "digits" && !event.ctrlKey && !event.metaKey && (/^\d$/.test(event.key) || event.key === "Backspace")) {
            event.preventDefault(); enter(event.key);
          }
        }}
        className="fixed inset-x-0 top-auto bottom-0 mx-auto mb-0 max-h-[90dvh] w-full max-w-md overflow-auto overscroll-contain rounded-t-2xl bg-surface p-0 text-ink backdrop:bg-black/45">
        <div className="space-y-3 p-3 pb-[max(.75rem,env(safe-area-inset-bottom))]">
          <div className="flex items-center justify-between">
            <h2 id="time-sheet-title" className="font-semibold">{timeInputLabels[mode]}</h2>
            <button type="button" className={button} onClick={close}>닫기</button>
          </div>
          <p aria-live="polite" className={`text-center font-semibold tabular-nums ${invalid ? "text-lg text-expense" : "text-3xl"}`}>
            {invalid ? `${digits} · 없는 시간이에요` : label(result)}
          </p>
          {mode === "wheel" && open ? (
            <div className="relative grid grid-cols-3 before:absolute before:inset-x-0 before:top-[88px] before:h-[44px] before:rounded-xl before:bg-surface-2">
              <Wheel name="오전 오후" options={periods} index={Number(draft >= 720)} select={(n) => setDraft((t) => n * 720 + t % 720)} />
              <Wheel name="시" options={hours} index={Math.floor(draft / 60) % 12} select={(n) => setDraft((t) => t - Math.floor(t / 60) % 12 * 60 + n * 60)} />
              <Wheel name="분" options={minutes} index={draft % 60} select={(n) => setDraft((t) => t - t % 60 + n)} />
            </div>
          ) : mode !== "wheel" && (
            <div className="grid grid-cols-2 gap-1">
              {periods.map((p, i) => <button type="button" key={p} aria-pressed={(invalid ? Number(pm) : Number(displayed >= 720)) === i} className={button} onClick={() => selectPeriod(i)}>{p}</button>)}
            </div>
          )}
          {mode === "digits" && (
            <div className="grid grid-cols-3 gap-1">
              {["1","2","3","4","5","6","7","8","9","다시","0","Backspace"].map((key) => (
                <button type="button" key={key} className={button} aria-label={key === "Backspace" ? "한 글자 지우기" : undefined}
                  onClick={() => enter(key)}>{key === "Backspace" ? "⌫" : key}</button>
              ))}
            </div>
          )}
          {mode === "tap" && (
            <>
              <div role="group" aria-label="시" className="grid grid-cols-6 gap-1">
                <span className="col-span-full text-sm text-muted">시</span>
                {Array.from({ length: 12 }, (_, i) => i + 1).map((h) => <button type="button" className={button} key={h} aria-pressed={Math.floor(draft / 60) % 12 === h % 12}
                  onClick={() => setDraft((draft >= 720 ? 720 : 0) + h % 12 * 60 + draft % 60)}>{h}</button>)}
              </div>
              <div role="group" aria-label="분" className="grid grid-cols-6 gap-1">
                <span className="col-span-full text-sm text-muted">분</span>
                {minutes.filter((_, i) => i % 5 === 0).map((m) => <button type="button" className={button} key={m} aria-pressed={draft % 60 === Number(m)}
                  onClick={() => setDraft(draft - draft % 60 + Number(m))}>{m}</button>)}
              </div>
              <div className="grid grid-cols-2 gap-1">
                {[-1, 1].map((step) => <button type="button" key={step} className={button} onClick={() => setDraft((draft + step + 1440) % 1440)}>
                  {step < 0 ? "1분 앞으로" : "1분 뒤로"}</button>)}
              </div>
            </>
          )}
          <button type="button" disabled={invalid} className={`${control} w-full bg-accent font-semibold text-accent-ink disabled:opacity-50`}
            onClick={() => { onChange(result == null ? "" : clockValue(result)); close(); }}>확인</button>
        </div>
      </dialog>
    </div>
  );
}
