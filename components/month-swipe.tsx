"use client";

import { useLayoutEffect, useRef } from "react";
import { useSwipeX } from "./use-swipe-x";

const DISTANCE = 60;
const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** 본문을 왼쪽으로 밀면 다음 달, 오른쪽으로 밀면 이전 달. 안에 있는 MonthSwitcher 의 링크를 대신 누른다 */
export function MonthSwipe({ month, children }: { month: string; children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const going = useRef<{ from: string; side: number } | null>(null);

  const link = (dx: number) => box.current?.querySelector<HTMLAnchorElement>(`a[data-month-step="${dx < 0 ? "next" : "prev"}"]`);

  function place(x: number, animate: boolean) {
    const el = box.current;
    if (!el) return;
    el.style.transition = animate && !calm() ? "transform 180ms ease-out" : "";
    // 0 일 때 transform 을 남기면 안쪽 fixed 요소의 위치가 어긋난다
    el.style.transform = x ? `translateX(${x}px)` : "";
  }

  const swipe = useSwipeX(box, {
    ignore: "[data-swipe-row], input, textarea, select",
    // 갈 달이 없으면 조금만 따라온다
    onMove: (dx) => place(dx * (link(dx) ? 0.5 : 0.12), false),
    onEnd(dx) {
      place(0, true);
      const target = Math.abs(dx) >= DISTANCE ? link(dx) : null;
      if (!target) return;
      going.current = { from: month, side: dx < 0 ? 1 : -1 };
      target.click();
    },
  });

  // 민 방향에서 새 달이 들어온다
  useLayoutEffect(() => {
    const move = going.current;
    if (!move || move.from === month) return;
    going.current = null;
    place(0, false);
    if (!calm()) box.current?.animate([{ opacity: 0, transform: `translateX(${move.side * 48}px)` }, {}], { duration: 200, easing: "ease-out" });
  }, [month]);

  return (
    <div ref={box} {...swipe} className="min-h-[calc(100dvh-8rem-env(safe-area-inset-top))] touch-pan-y touch-pinch-zoom space-y-4">
      {children}
    </div>
  );
}
