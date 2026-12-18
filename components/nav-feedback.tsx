"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";

/** 이동이 실패하거나 취소돼도 표시가 계속 남지 않게 한다 */
const GIVE_UP_MS = 8000;

/** 링크를 누르면 새 화면이 올 때까지 누른 항목을 흐리게 하고 위쪽에 진행 막대를 보여 준다 */
export function NavFeedback() {
  const location = `${usePathname()}?${useSearchParams()}`;
  const [from, setFrom] = useState<{ location: string } | null>(null);
  const pressed = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const link = (e.target as Element | null)?.closest?.("a");
      if (!link || link.target || link.hasAttribute("download") || link.origin !== window.location.origin) return;
      if (link.pathname === window.location.pathname && link.search === window.location.search) return;
      pressed.current?.removeAttribute("data-pending");
      pressed.current = link;
      link.setAttribute("data-pending", "");
      setFrom({ location }); // 누를 때마다 새 객체라 포기 시간도 다시 센다
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, [location]);

  useEffect(() => {
    if (from === null) return;
    const clear = () => {
      pressed.current?.removeAttribute("data-pending");
      pressed.current = null;
      setFrom(null);
    };
    const timer = setTimeout(clear, from.location === location ? GIVE_UP_MS : 0);
    return () => clearTimeout(timer);
  }, [from, location]);

  if (from?.location !== location) return null;
  return <div className="nav-progress" role="progressbar" aria-label="화면을 여는 중" />;
}
