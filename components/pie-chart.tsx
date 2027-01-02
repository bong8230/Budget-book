"use client";

import { useState } from "react";
import { pieSlices, ringPath } from "@/lib/report/pie";
import { formatWon } from "./format";

const CORNER = 5;

/** 도넛 그래프. 고른 조각의 이름과 금액을 가운데에 보여 준다. 정확한 값은 아래 목록이 보여 준다 */
export function PieChart({ data, label }: { data: { name: string; amount: number }[]; label: string }) {
  const [picked, setPicked] = useState(0);
  if (data.length < 2) return null;
  const slices = pieSlices(data);
  const total = data.reduce((sum, d) => sum + d.amount, 0);
  const active = slices[picked] ?? slices[0];
  const percent = (amount: number) => Math.round((amount / total) * 100);
  return (
    <figure className="relative mx-auto mt-4 w-full max-w-64">
      <svg viewBox="-112 -112 224 224" className="w-full" role="img" aria-label={`${label} 원형 그래프. ${slices.map((s) => `${s.name} ${percent(s.amount)}%`).join(", ")}`}>
        {slices.map((s, i) => (
          <path
            key={i}
            d={ringPath(s.start, s.end, 72, s === active ? 108 : 100, CORNER, 3)}
            fill={s.color}
            stroke={s.color}
            strokeWidth={CORNER * 2}
            strokeLinejoin="round"
            opacity={s === active ? 1 : 0.75}
            onClick={() => setPicked(i)}
            className="cursor-pointer transition-opacity"
          />
        ))}
      </svg>
      <figcaption aria-live="polite" className="tabular pointer-events-none absolute inset-0 m-auto flex size-[58%] flex-col items-center justify-center text-center">
        <span className="line-clamp-2 text-sm text-muted">{active.name}</span>
        <b className="text-lg leading-tight">{formatWon(active.amount)}</b>
        <span className="text-sm text-muted">{percent(active.amount)}%</span>
      </figcaption>
    </figure>
  );
}
