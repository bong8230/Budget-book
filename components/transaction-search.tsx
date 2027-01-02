"use client";

import Link from "next/link";
import { useState } from "react";
import { conditionCount, type SearchFilter } from "@/lib/search";
import { SearchConditions, type SearchOptions } from "./search-conditions";

/** 검색 화면. 검색어와 여러 조건을 함께 쓴다. open: 조건을 펼친 채로 연다 */
export function SearchPanel({ filter, options, open }: { filter: SearchFilter; options: SearchOptions; open: boolean }) {
  const count = conditionCount(filter);
  return (
    <form key={JSON.stringify(filter)} action="/transactions" method="get" role="search" className="space-y-2">
      <input type="hidden" name="search" value="1" />
      <div className="flex items-center gap-2">
        <input type="search" name="q" aria-label="내역 검색" placeholder="지출내역, 메모, 가게 이름" defaultValue={filter.q} className="h-11 min-w-0 flex-1 rounded-xl border border-line bg-surface px-3" />
        <button type="submit" className="h-11 shrink-0 rounded-xl bg-accent px-3.5 font-semibold text-accent-ink">
          검색
        </button>
        <Link href="/transactions" className="shrink-0 px-1.5 py-3 text-sm text-muted">
          닫기
        </Link>
      </div>
      <details open={open} className="group rounded-2xl border border-line bg-surface">
        <summary className="flex min-h-11 cursor-pointer list-none items-center px-4 text-sm font-semibold [&::-webkit-details-marker]:hidden">
          상세 조건{count > 0 && <span className="ml-1.5 text-accent">{count}개 적용 중</span>}
          <span aria-hidden className="ml-auto text-muted transition-transform group-open:rotate-90">
            ›
          </span>
        </summary>
        <div className="border-t border-line p-4">
          <SearchConditions filter={filter} options={options} />
          {count > 0 && (
            <Link href={`/transactions?search=1${filter.q ? `&q=${encodeURIComponent(filter.q)}` : ""}`} className="mt-2 block py-2 text-center text-sm text-muted">
              조건 지우기
            </Link>
          )}
        </div>
      </details>
    </form>
  );
}

/** 돋보기로 펼친 검색칸 */
function SearchForm({ onClose }: { onClose: () => void }) {
  return (
    <form
      action="/transactions"
      method="get"
      role="search"
      onKeyDown={(e) => {
        if (e.key === "Escape") onClose();
      }}
      className="flex w-full items-center gap-2"
    >
      <input
        type="search"
        name="q"
        required
        autoFocus
        aria-label="내역 검색"
        placeholder="지출내역, 메모, 가게 이름"
        className="h-11 min-w-0 flex-1 rounded-xl border border-line bg-surface px-3"
      />
      <button type="submit" className="h-11 shrink-0 rounded-xl bg-accent px-3.5 font-semibold text-accent-ink">
        검색
      </button>
      <Link href="/transactions?search=1" className="shrink-0 py-3 text-sm text-accent">
        상세
      </Link>
      <button type="button" onClick={onClose} className="h-11 shrink-0 pr-1.5 text-sm text-muted">
        닫기
      </button>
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
