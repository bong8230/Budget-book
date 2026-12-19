"use client";

import { useEffect, useRef, type RefObject } from "react";

/** 이만큼 움직이면 방향을 정한다 */
const SLOP = 10;
/** 화면 끝에서 시작한 밀기는 휴대폰의 뒤로 가기에 맡긴다 */
const EDGE = 24;

type Options = {
  /** 여기서 시작한 밀기는 무시한다 */
  ignore?: string;
  onMove: (dx: number) => void;
  /** 손을 떼면 움직인 거리. 중간에 끊기면 0 */
  onEnd: (dx: number) => void;
};

/** 손가락으로 좌우로 밀기. 붙이는 요소에 touch-pan-y 를 함께 줘야 세로 스크롤과 나뉜다 */
export function useSwipeX(target: RefObject<HTMLElement | null>, { ignore, onMove, onEnd }: Options) {
  const drag = useRef<{ id: number; x: number; y: number; active: boolean } | null>(null);
  const swiped = useRef(false);

  // 브라우저가 가로 밀기를 스크롤로 여기면 그다음 첫 탭을 무시한다. 우리가 처리하는 밀기라고 알린다
  // (React 의 onTouchMove 는 passive 라 막을 수 없다)
  useEffect(() => {
    const el = target.current;
    if (!el) return;
    const claim = (e: TouchEvent) => {
      const d = drag.current;
      const t = e.touches[0];
      if (d && e.cancelable && (d.active || Math.abs(t.clientX - d.x) > Math.abs(t.clientY - d.y))) e.preventDefault();
    };
    el.addEventListener("touchmove", claim, { passive: false });
    return () => el.removeEventListener("touchmove", claim);
  }, [target]);

  function finish(e: React.PointerEvent, canceled: boolean) {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    if (d.active) onEnd(canceled ? 0 : e.clientX - d.x);
  }

  return {
    onPointerDown(e: React.PointerEvent) {
      swiped.current = false;
      if (!e.isPrimary) {
        // 두 손가락 확대는 밀기가 아니다
        if (drag.current?.active) onEnd(0);
        drag.current = null;
        return;
      }
      drag.current = null;
      if (e.pointerType === "mouse" || e.clientX < EDGE || e.clientX > window.innerWidth - EDGE) return;
      if (ignore && (e.target as Element).closest(ignore)) return;
      drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, active: false };
    },
    onPointerMove(e: React.PointerEvent) {
      const d = drag.current;
      if (!d || d.id !== e.pointerId) return;
      const dx = e.clientX - d.x;
      const dy = e.clientY - d.y;
      if (!d.active) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) < SLOP) return;
        if (Math.abs(dx) <= Math.abs(dy)) {
          drag.current = null;
          return;
        }
        d.active = true;
        swiped.current = true;
      }
      onMove(dx);
    },
    onPointerUp: (e: React.PointerEvent) => finish(e, false),
    onPointerCancel: (e: React.PointerEvent) => finish(e, true),
    /** 밀고 난 손가락이 링크를 누른 것으로 처리되지 않게 한다 (코드나 키보드로 누른 것은 통과) */
    onClickCapture(e: React.MouseEvent) {
      if (!swiped.current || !e.nativeEvent.isTrusted || e.detail === 0) return;
      swiped.current = false;
      e.preventDefault();
      e.stopPropagation();
    },
  };
}
