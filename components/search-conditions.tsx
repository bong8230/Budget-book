"use client";

import { useRef } from "react";
import type { SearchFilter } from "@/lib/search";
import { inputClass } from "./form-bits";
import { todayIso } from "./format";

export type SearchOptions = { categories: { id: string; name: string; type: string }[]; payments: { id: string; name: string }[]; authors: { id: string; name: string }[] };

const TYPE = { expense: "지출", income: "수입", transfer: "이체" };
const shift = (day: string, months: number, date: number) => {
  const [y, m] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + months, date)).toISOString().slice(0, 10);
};

/** 검색 조건 입력칸. 검색 form 안에 둔다 */
export function SearchConditions({ filter, options }: { filter: SearchFilter; options: SearchOptions }) {
  const from = useRef<HTMLInputElement>(null);
  const to = useRef<HTMLInputElement>(null);
  const today = todayIso();
  const presets = [
    ["이번 달", shift(today, 0, 1), shift(today, 1, 0)],
    ["지난달", shift(today, -1, 1), shift(today, 0, 0)],
    ["최근 3개월", shift(today, -2, 1), today],
    ["올해", `${today.slice(0, 4)}-01-01`, `${today.slice(0, 4)}-12-31`],
    ["전체", "", ""],
  ];
  const label = "mb-1 block text-xs text-muted";
  return (
    <div className="space-y-3">
      <fieldset>
        <legend className={label}>기간</legend>
        <div className="mb-2 flex flex-wrap gap-1.5">
          {presets.map(([name, start, end]) => (
            <button
              key={name}
              type="button"
              onClick={() => {
                if (from.current) from.current.value = start;
                if (to.current) to.current.value = end;
              }}
              className="h-9 rounded-full border border-line px-3 text-sm text-muted active:bg-surface-2"
            >
              {name}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <input ref={from} type="date" name="from" aria-label="시작 날짜" defaultValue={filter.from} className={inputClass} />
          <input ref={to} type="date" name="to" aria-label="끝 날짜" defaultValue={filter.to} className={inputClass} />
        </div>
      </fieldset>
      <fieldset>
        <legend className={label}>금액</legend>
        <div className="grid grid-cols-2 gap-2">
          <input name="min" inputMode="numeric" aria-label="최소 금액" placeholder="얼마부터" defaultValue={filter.min} className={inputClass} />
          <input name="max" inputMode="numeric" aria-label="최대 금액" placeholder="얼마까지" defaultValue={filter.max} className={inputClass} />
        </div>
      </fieldset>
      <div className="grid grid-cols-2 gap-2">
        <label>
          <span className={label}>종류</span>
          <select name="type" defaultValue={filter.type} className={inputClass}>
            <option value="">전체</option>
            {Object.entries(TYPE).map(([value, name]) => (
              <option key={value} value={value}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className={label}>반복 결제</span>
          <select name="repeat" defaultValue={filter.repeat} className={inputClass}>
            <option value="">전체</option>
            <option value="only">반복으로 등록된 것만</option>
            <option value="without">반복으로 등록된 것 빼고</option>
          </select>
        </label>
        <label>
          <span className={label}>카테고리</span>
          <select name="category" defaultValue={filter.category} className={inputClass}>
            <option value="">전체</option>
            <option value="none">미분류</option>
            {(["expense", "income"] as const).map((type) => (
              <optgroup key={type} label={TYPE[type]}>
                {options.categories
                  .filter((c) => c.type === type)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>
        </label>
        <label>
          <span className={label}>결제수단</span>
          <select name="payment" defaultValue={filter.payment} className={inputClass}>
            <option value="">전체</option>
            <option value="none">정하지 않음</option>
            {options.payments.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        {options.authors.length > 1 && (
          <label>
            <span className={label}>입력한 사람</span>
            <select name="author" defaultValue={filter.author} className={inputClass}>
              <option value="">전체</option>
              {options.authors.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <button type="submit" className="h-11 w-full rounded-xl bg-accent font-semibold text-accent-ink">
        이 조건으로 찾기
      </button>
    </div>
  );
}
