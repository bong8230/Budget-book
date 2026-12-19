"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { trashRowAction } from "@/app/(app)/actions";
import { useSwipeX } from "./use-swipe-x";

const WIDTH = 80;

/** 내역 한 줄. 왼쪽으로 밀면 삭제 버튼이 나온다 */
export function SwipeRow({ id, children }: { id: string; children: React.ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [failed, setFailed] = useState(false);
  const [pending, start] = useTransition();
  const base = open ? -WIDTH : 0;

  const swipe = useSwipeX(root, {
    onMove(dx) {
      setDragging(true);
      if (track.current) track.current.style.transform = `translateX(${Math.min(0, Math.max(-WIDTH, base + dx))}px)`;
    },
    onEnd(dx) {
      setDragging(false);
      const next = base + dx < -WIDTH / 2;
      setOpen(next);
      if (next) setFailed(false);
      // 상태가 그대로면 React 가 스타일을 다시 쓰지 않으므로 직접 맞춘다
      if (track.current) track.current.style.transform = next ? `translateX(${-WIDTH}px)` : "";
    },
  });

  // 다른 곳을 누르면 닫는다
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);

  return (
    <div ref={root} data-swipe-row className="touch-pan-y touch-pinch-zoom overflow-hidden" {...swipe}>
      <div
        ref={track}
        className={`relative ${dragging ? "" : "motion-safe:transition-transform"}`}
        style={{ transform: open ? `translateX(${-WIDTH}px)` : "" }}
      >
        <div
          className={pending ? "opacity-40" : undefined}
          onClickCapture={(e) => {
            if (!open) return;
            e.preventDefault();
            e.stopPropagation();
            setOpen(false);
          }}
        >
          {children}
        </div>
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const { ok } = await trashRowAction(id);
              if (ok) return;
              setOpen(false);
              setFailed(true);
            })
          }
          style={{ width: WIDTH }}
          className={`absolute inset-y-0 left-full bg-expense text-sm font-bold text-bg ${open || dragging ? "" : "invisible"}`}
        >
          삭제
        </button>
      </div>
      {failed && (
        <p role="alert" className="px-2 pb-2 text-xs text-expense">
          삭제하지 못했어요. 다시 시도해주세요.
        </p>
      )}
    </div>
  );
}
