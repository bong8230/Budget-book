"use client";

import { useState } from "react";
import { pieSlices, visibleSide } from "@/lib/report/pie";
import { formatWon } from "./format";

const CX = 170;
const CY = 92;
const RX = 138;
const RY = 78;
const DEPTH = 24;
const point = (angle: number, r = 1, drop = 0) => `${(CX + RX * r * Math.cos(angle)).toFixed(2)},${(CY + RY * r * Math.sin(angle) + drop).toFixed(2)}`;

/** 입체 원형 그래프. 조각을 누르면 이름과 금액이 보인다. 정확한 값은 아래 목록이 보여 준다 */
export function PieChart({ data, label }: { data: { name: string; amount: number }[]; label: string }) {
  const [picked, setPicked] = useState(0);
  if (data.length < 2) return null;
  const slices = pieSlices(data);
  const total = data.reduce((sum, d) => sum + d.amount, 0);
  const active = slices[picked] ?? slices[0];
  const percent = (amount: number) => Math.round((amount / total) * 100);
  return (
    <figure className="mt-3">
      <svg viewBox="0 0 340 200" className="mx-auto w-full max-w-sm" role="img" aria-label={`${label} 원형 그래프. ${slices.map((s) => `${s.name} ${percent(s.amount)}%`).join(", ")}`}>
        {slices.flatMap((s, i) =>
          visibleSide(s.start, s.end).map(([from, to]) => {
            const d = `M${point(from)}A${RX},${RY} 0 0 1 ${point(to)}L${point(to, 1, DEPTH)}A${RX},${RY} 0 0 0 ${point(from, 1, DEPTH)}Z`;
            return (
              <g key={`${i}-${from}`} onClick={() => setPicked(i)}>
                <path d={d} fill={s.color} />
                <path d={d} fill="#000" opacity="0.28" />
              </g>
            );
          }),
        )}
        {slices.map((s, i) => (
          <path
            key={s.name}
            d={`M${CX},${CY}L${point(s.start)}A${RX},${RY} 0 ${s.end - s.start > Math.PI ? 1 : 0} 1 ${point(s.end)}Z`}
            fill={s.color}
            stroke="var(--surface)"
            strokeWidth="2"
            strokeLinejoin="round"
            opacity={s === active ? 1 : 0.82}
            onClick={() => setPicked(i)}
            className="cursor-pointer"
          />
        ))}
        {slices.map((s) =>
          percent(s.amount) >= 7 ? (
            <text
              key={s.name}
              x={CX + RX * 0.66 * Math.cos((s.start + s.end) / 2)}
              y={CY + RY * 0.66 * Math.sin((s.start + s.end) / 2)}
              dy="0.35em"
              textAnchor="middle"
              fontSize="14"
              fontWeight="700"
              fill="#fff"
              stroke="rgba(0,0,0,0.55)"
              strokeWidth="3"
              paintOrder="stroke"
              pointerEvents="none"
            >
              {percent(s.amount)}%
            </text>
          ) : null,
        )}
      </svg>
      <figcaption aria-live="polite" className="tabular mt-1 flex items-center justify-center gap-1.5 text-sm">
        <i aria-hidden className="inline-block size-2.5 rounded-sm" style={{ background: active.color }} />
        {active.name} <b>{formatWon(active.amount)}</b>
        <span className="text-muted">{percent(active.amount)}%</span>
      </figcaption>
    </figure>
  );
}
