"use client";

import Link from "next/link";
import { startTransition, useState } from "react";
import { saveHomeRecurring } from "@/app/(app)/settings/display/theme-action";
import { formatWon } from "./format";

type Props = {
  limit: number | null;
  /** 이번 달에 등록된 지출 전부 (미래 날짜 포함) */
  spent: number;
  /** 그중 반복 결제 */
  fixed: number;
  /** 아직 나가거나 들어오지 않은 금액. rest 는 반복 결제를 뺀 것 */
  future: { all: number; rest: number; income: number };
  /** 처음에 반복 결제를 넣어 보여 줄지 */
  withRecurring: boolean;
  income: number;
  /** 아직 내역이 없는 반복 지출 */
  unregistered: number;
  /** 오늘을 포함해 이번 달에 남은 날 */
  daysLeft: number;
  /** 이번 달이 지난 비율 (0~1) */
  elapsed: number;
};

export function BudgetGauge({ limit, spent: all, fixed, future, withRecurring, income, unregistered, daysLeft, elapsed }: Props) {
  const [on, setOn] = useState(withRecurring);
  const spent = on ? all : all - fixed;
  const waiting = on ? future.all : future.rest;
  // 하루에 쓸 수 있는 돈은 어느 쪽으로 보든 반복 결제와 나갈 돈을 모두 뺀 값이다
  const reserved = all - spent + unregistered;
  function choose(next: boolean) {
    setOn(next);
    startTransition(() => saveHomeRecurring(next).catch(() => {}));
  }
  return (
    <section aria-label="이번 달 요약" className="overflow-hidden rounded-2xl border border-line bg-surface">
      <div className="p-5">
        {limit ? <Remaining limit={limit} spent={spent} reserved={reserved} daysLeft={daysLeft} elapsed={elapsed} /> : <Spent spent={spent} />}
        {(fixed > 0 || !on) && (
          <div role="radiogroup" aria-label="이번 달 지출에 반복 결제" className="mt-4 flex rounded-full border border-line p-0.5 text-sm">
            {[true, false].map((value) => (
              <button
                key={String(value)}
                type="button"
                role="radio"
                aria-checked={on === value}
                onClick={() => choose(value)}
                className={`flex-1 rounded-full py-1.5 ${on === value ? "bg-accent font-semibold text-accent-ink" : "text-muted"}`}
              >
                {value ? "반복 결제 포함" : "반복 결제 빼고"}
              </button>
            ))}
          </div>
        )}
        {waiting > 0 && <p className="tabular mt-2 text-xs text-muted">지출에는 아직 나가지 않은 {formatWon(waiting)}이 들어 있어요</p>}
      </div>
      <dl className="tabular grid grid-cols-2 divide-x divide-line border-t border-line text-sm">
        <div className="flex flex-wrap items-baseline justify-between gap-x-2 px-4 py-3">
          <dt className="text-muted">수입</dt>
          <dd className="font-semibold text-income">{formatWon(income)}{future.income > 0 && <span className="block text-right text-xs font-normal text-muted">예정 {formatWon(future.income)} 포함</span>}</dd>
        </div>
        <div className="flex flex-wrap items-baseline justify-between gap-x-2 px-4 py-3">
          <dt className="text-muted">지출</dt>
          <dd className="font-semibold">{formatWon(spent)}</dd>
        </div>
      </dl>
    </section>
  );
}

function Spent({ spent }: { spent: number }) {
  return (
    <>
      <p className="text-sm text-muted">이번 달 지출</p>
      <p className="tabular mt-1 text-4xl font-bold tracking-tight">{formatWon(spent)}</p>
      <Link href="/settings/budget" className="mt-3 inline-block text-sm font-semibold text-accent">
        월 예산을 정하면 하루에 쓸 수 있는 돈을 알려드려요
      </Link>
    </>
  );
}

function Remaining({ limit, spent, reserved, daysLeft, elapsed }: Pick<Props, "spent" | "daysLeft" | "elapsed"> & { limit: number; reserved: number }) {
  const ratio = spent / limit;
  const remaining = limit - spent;
  const free = remaining - reserved;
  const perDay = Math.floor(free / daysLeft / 100) * 100;
  const tone = ratio >= 1 ? "bg-expense" : ratio >= 0.8 ? "bg-warn" : "bg-accent";
  return (
    <>
      <p className="text-sm text-muted">{remaining >= 0 ? "이번 달 남은 예산" : "이번 달 예산 초과"}</p>
      <p className={`tabular mt-1 text-4xl font-bold tracking-tight ${remaining < 0 ? "text-expense" : ""}`}>{formatWon(Math.abs(remaining))}</p>
      {remaining >= 0 && (
        <p className="tabular mt-2 text-[15px]">
          {free < 0 ? (
            <span className="text-expense">나갈 돈까지 내면 {formatWon(-free)} 모자라요</span>
          ) : (
            <>
              {daysLeft}일 동안 하루 <b>{formatWon(perDay)}</b>씩 쓸 수 있어요
            </>
          )}
          {reserved > 0 && free >= 0 && <span className="block text-xs text-muted">반복 결제와 나갈 돈 {formatWon(reserved)}은 빼고 계산했어요</span>}
        </p>
      )}
      {/* 세로줄은 오늘. 막대가 세로줄을 넘으면 날짜보다 빨리 쓰는 중이다 */}
      <div className="relative mt-5">
        <div
          className="h-3 overflow-hidden rounded-full bg-surface-2"
          role="progressbar"
          aria-label="예산 사용"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(Math.min(ratio, 1) * 100)}
        >
          <div className={`h-full rounded-full ${tone}`} style={{ width: `${Math.min(ratio, 1) * 100}%` }} />
        </div>
        <i aria-hidden className="absolute -top-1 h-5 w-0.5 -translate-x-1/2 rounded-full bg-ink" style={{ left: `${elapsed * 100}%` }} />
      </div>
      <p className="tabular mt-2.5 flex justify-between text-xs text-muted">
        <span>
          예산 {formatWon(limit)} 중 {Math.round(ratio * 100)}% 사용
        </span>
        <span className="flex items-center gap-1.5">
          <i aria-hidden className="h-3 w-0.5 rounded-full bg-ink" />
          오늘
        </span>
      </p>
    </>
  );
}
