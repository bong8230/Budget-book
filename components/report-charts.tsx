"use client";

import Link from "next/link";
import { useState } from "react";
import { pieColor } from "@/lib/report/pie";
import { formatWon, monthLabel } from "./format";

/* ───────── 월별 수입·지출 (묶은 막대, 2계열) ───────── */

export type MonthTotal = { month: string; income: number; expense: number };

const short = new Intl.NumberFormat("ko-KR", { notation: "compact", maximumFractionDigits: 1 });

function niceMax(v: number) {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  const n = v / p;
  return ([1, 1.5, 2, 3, 4, 5, 6, 8].find((step) => n <= step) ?? 10) * p;
}

export function MonthlyBars({ data }: { data: MonthTotal[] }) {
  const [active, setActive] = useState<number | null>(null);
  const W = 340;
  const H = 180;
  const pad = { l: 36, r: 4, t: 8, b: 22 };
  const max = niceMax(Math.max(1, ...data.map((d) => Math.max(d.income, d.expense))));
  const plotW = W - pad.l - pad.r;
  const plotH = H - pad.t - pad.b;
  const slot = plotW / data.length;
  const bw = Math.min(14, (slot - 10) / 2);
  const y = (v: number) => pad.t + plotH - (v / max) * plotH;
  const ticks = [0, max / 2, max];
  const last = data.length - 1;

  // 4px 둥근 끝, 바닥은 각지게
  const bar = (x: number, v: number) => {
    const top = y(v);
    const h = pad.t + plotH - top;
    if (h <= 0) return "";
    const r = Math.min(4, h, bw / 2);
    return `M${x},${pad.t + plotH}V${top + r}Q${x},${top} ${x + r},${top}H${x + bw - r}Q${x + bw},${top} ${x + bw},${top + r}V${pad.t + plotH}Z`;
  };

  const a = active ?? last;

  return (
    <figure>
      <div className="mb-2 flex items-center gap-4 text-xs text-muted" aria-hidden>
        <span className="flex items-center gap-1.5">
          <i className="inline-block size-2.5 rounded-sm bg-chart-income" /> 수입
        </span>
        <span className="flex items-center gap-1.5">
          <i className="inline-block size-2.5 rounded-sm bg-chart-expense" /> 지출
        </span>
      </div>

      <div className="relative">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="최근 월별 수입과 지출 막대 차트" onMouseLeave={() => setActive(null)}>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke="var(--line)" strokeWidth={1} />
              <text x={pad.l - 6} y={y(t)} dy="0.32em" textAnchor="end" fontSize="10" fill="var(--muted)">
                {short.format(t)}
              </text>
            </g>
          ))}
          {data.map((d, i) => {
            const cx = pad.l + slot * i + slot / 2;
            const x1 = cx - bw - 1; // 막대 사이 2px 간격
            const x2 = cx + 1;
            return (
              <g key={d.month} opacity={active === null || active === i ? 1 : 0.45}>
                <path d={bar(x1, d.income)} fill="var(--chart-income)" />
                <path d={bar(x2, d.expense)} fill="var(--chart-expense)" />
                <text x={cx} y={H - 6} textAnchor="middle" fontSize="10" fill={i === a ? "var(--ink)" : "var(--muted)"}>
                  {Number(d.month.slice(5))}월
                </text>
                {/* 마크보다 넓은 히트 영역 */}
                <rect
                  x={pad.l + slot * i}
                  y={pad.t}
                  width={slot}
                  height={plotH + pad.b}
                  fill="transparent"
                  onMouseEnter={() => setActive(i)}
                  onClick={() => setActive(i)}
                />
              </g>
            );
          })}
        </svg>
      </div>

      {/* 선택한 달 (기본: 이번 달) 값: 툴팁 역할을 하는 고정 판독 영역 */}
      <figcaption className="tabular mt-2 flex items-baseline justify-between rounded-xl bg-surface-2 px-3 py-2 text-sm" aria-live="polite">
        <span className="font-semibold">{monthLabel(data[a].month)}</span>
        <span className="flex gap-3">
          <span>
            <span className="text-muted">수입 </span>
            {formatWon(data[a].income)}
          </span>
          <span>
            <span className="text-muted">지출 </span>
            {formatWon(data[a].expense)}
          </span>
        </span>
      </figcaption>

      <details className="mt-2">
        <summary className="cursor-pointer text-xs text-muted">표로 보기</summary>
        <table className="tabular mt-2 w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-muted">
              <th className="py-1 font-normal">월</th>
              <th className="py-1 text-right font-normal">수입</th>
              <th className="py-1 text-right font-normal">지출</th>
              <th className="py-1 text-right font-normal">차액</th>
            </tr>
          </thead>
          <tbody>
            {data.map((d) => (
              <tr key={d.month} className="border-t border-line">
                <td className="py-1.5">{monthLabel(d.month)}</td>
                <td className="py-1.5 text-right">{formatWon(d.income)}</td>
                <td className="py-1.5 text-right">{formatWon(d.expense)}</td>
                <td className="py-1.5 text-right">{formatWon(d.income - d.expense)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}

/** change: 지난달보다 늘거나 준 금액. 비교할 지난달이 없으면 null */
function Change({ value }: { value: number | null }) {
  if (!value) return null;
  return (
    <span>
      <span aria-hidden className={value > 0 ? "text-expense" : "text-income"}>
        {value > 0 ? "▲" : "▼"}
      </span>{" "}
      {formatWon(Math.abs(value))}
      <span className="sr-only">{value > 0 ? " 증가" : " 감소"}</span>
    </span>
  );
}

/** 원형 그래프의 어느 조각인지 */
function Swatch({ index }: { index: number }) {
  return <i aria-hidden className="mr-1.5 inline-block size-2.5 rounded-sm" style={{ background: pieColor(index) }} />;
}

/* ───────── 카테고리 비중 (단일 계열 가로 막대) ───────── */

/** change: 지난달보다 늘거나 준 금액. 비교할 지난달이 없으면 null */
export type CategoryShare = { name: string; href: string; amount: number; change: number | null };

export function CategoryBars({ label, data, total, emptyText }: { label: string; data: CategoryShare[]; total: number; emptyText: string }) {
  if (data.length === 0) return <p className="py-6 text-center text-sm text-muted">{emptyText}</p>;
  const top = data[0].amount;
  return (
    <ul className="divide-y divide-line" aria-label={label}>
      {data.map((c, i) => (
        <li key={c.href} className="tabular">
          <Link href={c.href} className="-mx-2 block rounded-xl px-2 py-3 active:bg-surface-2">
            <div className="flex justify-between text-[15px]">
              <span>
                {data.length > 1 && <Swatch index={i} />}
                {c.name}
              </span>
              <span className="font-semibold">
                {formatWon(c.amount)}
                <span aria-hidden className="ml-2 font-normal text-muted">›</span>
              </span>
            </div>
            <div className="mt-1.5 h-2 rounded-full bg-surface-2">
              <div className="h-full rounded-full bg-chart-expense" style={{ width: `${(c.amount / top) * 100}%` }} />
            </div>
            <div className="mt-1.5 flex justify-between text-xs text-muted">
              <span>{total ? Math.round((c.amount / total) * 100) : 0}%</span>
              <Change value={c.change} />
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/* ───────── 반복 결제: 카테고리로 묶고, 누르면 그 아래에 항목을 펼친다 ───────── */

export type RecurringShare = CategoryShare & { id: string; category: string; round: { round: number; total: number } | null };

export function recurringGroups(data: RecurringShare[]) {
  return [...Map.groupBy(data, (r) => r.category)].map(([name, items]) => ({ name, items, amount: items.reduce((sum, r) => sum + r.amount, 0) })).sort((a, b) => b.amount - a.amount);
}

/** opened: 펼친 카테고리 이름. 항목 id 가 있으면 그 항목이 든 카테고리를 펼친다 */
export function RecurringGroups({ data, total, emptyText, opened, onOpen }: { data: RecurringShare[]; total: number; emptyText: string; opened: string[]; onOpen: (next: string[]) => void }) {
  if (data.length === 0) return <p className="py-6 text-center text-sm text-muted">{emptyText}</p>;
  const groups = recurringGroups(data).map((g) => ({ ...g, open: opened.includes(g.name) || g.items.some((r) => opened.includes(r.id)) }));
  const top = groups[0].amount;
  const toggle = (name: string) => onOpen(groups.filter((g) => (g.name === name ? !g.open : g.open)).map((g) => g.name));
  return (
    <ul className="tabular divide-y divide-line" aria-label="반복 결제별 지출">
      {groups.map((g, i) => (
        <li key={g.name} className="py-1">
          <button type="button" aria-expanded={g.open} onClick={() => toggle(g.name)} className="-mx-2 block w-[calc(100%+1rem)] rounded-xl px-2 py-2 text-left active:bg-surface-2">
            <span className="flex justify-between gap-3 text-[15px] font-semibold">
              <span>
                {groups.length > 1 && <Swatch index={i} />}
                {g.name} <span className="text-xs font-normal text-muted">{g.items.length}개</span>
              </span>
              <span>
                {formatWon(g.amount)}
                <span aria-hidden className={`ml-2 inline-block font-normal text-muted transition-transform ${g.open ? "rotate-90" : ""}`}>›</span>
              </span>
            </span>
            <span className="mt-1.5 block h-2 rounded-full bg-surface-2">
              <span className="block h-full rounded-full bg-chart-expense" style={{ width: `${(g.amount / top) * 100}%` }} />
            </span>
            <span className="mt-1.5 block text-xs text-muted">{total ? Math.round((g.amount / total) * 100) : 0}%</span>
          </button>
          {g.open && (
            <ul aria-label={`${g.name} 반복 결제`} className="mb-2">
              {g.items.map((r) => (
                <li key={r.id}>
                  <Link href={r.href} className="-mx-2 flex min-h-12 items-center gap-3 rounded-xl px-2 py-1 text-sm active:bg-surface-2">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{r.name}</span>
                      {r.round && (
                        <span className="block text-xs text-muted">
                          {r.round.total}회 중 {r.round.round}회차
                        </span>
                      )}
                    </span>
                    <span className="text-xs text-muted">
                      <Change value={r.change} />
                    </span>
                    <span>
                      {formatWon(r.amount)}
                      <span aria-hidden className="ml-2 text-muted">›</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </li>
      ))}
    </ul>
  );
}
