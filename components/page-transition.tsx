"use client";

import { usePathname } from "next/navigation";

/** 다른 화면으로 넘어가면 새 화면이 살짝 올라오며 나타난다 (같은 화면의 달·날짜 이동은 제외) */
export function PageTransition({ children }: { children: React.ReactNode }) {
  return (
    <div key={usePathname()} className="page-enter">
      {children}
    </div>
  );
}
