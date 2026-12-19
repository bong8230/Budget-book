"use client";

import Link from "next/link";
import { useState } from "react";

/** 검색 결과 화면에서는 query 가 있고, 펼친 검색칸에서는 onClose 가 있다 */
export function SearchForm({ query = "", onClose }: { query?: string; onClose?: () => void }) {
  return (
    <form
      key={query}
      action="/transactions"
      method="get"
      role="search"
      onKeyDown={(e) => {
        if (e.key === "Escape") onClose?.();
      }}
      className="flex w-full items-center gap-2"
    >
      <input
        type="search"
        name="q"
        required
        // 돋보기를 눌러 연 경우에만 바로 입력할 수 있게 한다
        autoFocus={Boolean(onClose)}
        aria-label="내역 검색"
        placeholder="지출내역, 메모, 가게 이름"
        defaultValue={query}
        className="h-11 min-w-0 flex-1 rounded-xl border border-line bg-surface px-3"
      />
      <button type="submit" className="h-11 shrink-0 rounded-xl bg-accent px-3.5 font-semibold text-accent-ink">
        검색
      </button>
      {onClose ? (
        <button type="button" onClick={onClose} className="h-11 shrink-0 px-1.5 text-sm text-muted">
          닫기
        </button>
      ) : (
        <Link href="/transactions" className="shrink-0 px-1.5 py-3 text-sm text-muted">
          닫기
        </Link>
      )}
    </form>
  );
}

/** 돋보기. 누르면 검색칸이 윗줄을 덮으며 열린다. 부모에 relative 가 있어야 한다 */
export function SearchButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      {open && (
        <div className="absolute inset-x-0 top-1/2 z-10 flex -translate-y-1/2 bg-bg">
          <SearchForm onClose={() => setOpen(false)} />
        </div>
      )}
      {/* 열린 동안에도 자리를 지켜 아래 내용이 밀리지 않게 한다 */}
      <button
        type="button"
        aria-label="검색 열기"
        onClick={() => setOpen(true)}
        className={`grid size-11 shrink-0 place-items-center rounded-full text-muted active:bg-surface-2 ${open ? "invisible" : ""}`}
      >
        <svg aria-hidden width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <circle cx="11" cy="11" r="6.5" />
          <path d="M16 16l4.5 4.5" />
        </svg>
      </button>
    </>
  );
}
