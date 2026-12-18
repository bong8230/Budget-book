"use client";

import { useEffect } from "react";

/** 달력에서 고른 날짜가 보이도록 목록을 옮긴다 */
export function ScrollToDay({ day }: { day: string }) {
  useEffect(() => {
    // Next 가 새 화면을 맨 위로 올린 다음에 옮긴다
    const frame = requestAnimationFrame(() => document.getElementById(`day-${day}`)?.scrollIntoView({ block: "start" }));
    return () => cancelAnimationFrame(frame);
  }, [day]);
  return null;
}
