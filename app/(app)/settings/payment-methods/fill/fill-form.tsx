"use client";

import { useActionState, useEffect, useState } from "react";
import { formatWon } from "@/components/format";
import { fillPaymentMethodAction, type FillState } from "./actions";

export type EmptyEntry = { id: string; date: string; title: string; note: string | null; payment: string | null; amount: number };

export function FillForm({ items, methods }: { items: EmptyEntry[]; methods: { id: string; name: string }[] }) {
  const [state, action, pending] = useActionState<FillState, FormData>(fillPaymentMethodAction, undefined);
  const [methodId, setMethodId] = useState("");
  const [filter, setFilter] = useState("");
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => {
    if (state?.ok) setPicked(new Set());
  }, [state]);

  // 예전 메모에 적혀 있던 결제수단별로 추려 볼 수 있게 한다
  const counts = new Map<string, number>();
  for (const i of items) counts.set(i.payment ?? "", (counts.get(i.payment ?? "") ?? 0) + 1);
  const shown = filter === "" || !counts.has(filter === "none" ? "" : filter) ? items : items.filter((i) => (i.payment ?? "none") === filter);
  const months = [...Map.groupBy(shown, (i) => i.date.slice(0, 7))];
  // 안 보이는 내역은 골라 두었어도 저장하지 않는다
  const chosen = shown.filter((i) => picked.has(i.id));

  const toggle = (ids: string[], on: boolean) =>
    setPicked((prev) => {
      const next = new Set(prev);
      for (const id of ids) if (on) next.add(id); else next.delete(id);
      return next;
    });

  return (
    <form action={action}>
      {chosen.map((i) => (
        <input key={i.id} type="hidden" name="ids" value={i.id} />
      ))}
      {counts.size > 1 && (
        <div role="group" aria-label="메모에 적힌 결제수단" className="mb-3 flex flex-wrap gap-1.5">
          {[["", `전체 ${items.length}`], ...[...counts].sort((a, b) => b[1] - a[1]).map(([name, n]) => [name || "none", `${name || "적힌 것 없음"} ${n}`])].map(([value, label]) => (
            <button key={value} type="button" aria-pressed={filter === value} onClick={() => setFilter(value)} className={`h-9 rounded-full border px-3 text-sm ${filter === value ? "border-accent font-semibold text-accent" : "border-line bg-surface text-muted"}`}>
              {label}
            </button>
          ))}
        </div>
      )}
      {months.map(([month, rows]) => {
        const all = rows.every((r) => picked.has(r.id));
        return (
          <section key={month} className="mb-4">
            <label className="flex items-center gap-3 px-1 py-2 text-sm font-semibold">
              <input type="checkbox" checked={all} onChange={() => toggle(rows.map((r) => r.id), !all)} className="size-5 accent-[var(--accent)]" />
              {Number(month.slice(0, 4))}년 {Number(month.slice(5))}월 전체 ({rows.length}건)
            </label>
            <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
              {rows.map((r) => (
                <li key={r.id}>
                  <label className="flex min-h-14 items-center gap-3 px-4 py-2">
                    <input type="checkbox" checked={picked.has(r.id)} onChange={(e) => toggle([r.id], e.target.checked)} className="size-5 shrink-0 accent-[var(--accent)]" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px]">
                        {r.title || "이름 없음"}
                        {r.note && <span className="ml-1.5 text-xs text-muted">{r.note}</span>}
                      </span>
                      <span className="block truncate text-xs text-muted">{[`${Number(r.date.slice(5, 7))}월 ${Number(r.date.slice(8))}일`, r.payment].filter(Boolean).join(" · ")}</span>
                    </span>
                    <span className="tabular shrink-0 text-[15px]">{formatWon(r.amount)}</span>
                  </label>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      <div className="sticky bottom-[calc(3.625rem+env(safe-area-inset-bottom))] z-10 -mx-4 space-y-2 border-t border-line bg-bg px-4 py-3">
        {state && (
          <p role="status" className={`text-sm ${state.ok ? "text-accent" : "text-expense"}`}>
            {state.message}
          </p>
        )}
        <div className="flex gap-2">
          <select name="methodId" aria-label="결제수단" required value={methodId} onChange={(e) => setMethodId(e.target.value)} className="h-12 min-w-0 flex-1 rounded-xl border border-line bg-surface px-3">
            <option value="">결제수단 고르기</option>
            {methods.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
          <button type="submit" disabled={pending || !chosen.length || !methodId} className="h-12 shrink-0 rounded-xl bg-accent px-5 font-bold text-accent-ink disabled:opacity-40">
            {pending ? "저장 중…" : `${chosen.length}건 채우기`}
          </button>
        </div>
      </div>
    </form>
  );
}
