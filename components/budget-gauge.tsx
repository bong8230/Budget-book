import Link from "next/link";
import { formatWon } from "./format";

type Props = {
  limit: number | null;
  spent: number;
  income: number;
  /** 이번 달 미래 날짜의 지출과 아직 내역이 없는 반복 지출 */
  reserved: number;
  /** 오늘을 포함해 이번 달에 남은 날 */
  daysLeft: number;
  /** 이번 달이 지난 비율 (0~1) */
  elapsed: number;
};

export function BudgetGauge({ limit, spent, income, reserved, daysLeft, elapsed }: Props) {
  return (
    <section aria-label="이번 달 요약" className="overflow-hidden rounded-2xl border border-line bg-surface">
      <div className="p-5">{limit ? <Remaining limit={limit} spent={spent} reserved={reserved} daysLeft={daysLeft} elapsed={elapsed} /> : <Spent spent={spent} />}</div>
      <dl className="tabular grid grid-cols-2 divide-x divide-line border-t border-line text-sm">
        <div className="flex flex-wrap items-baseline justify-between gap-x-2 px-4 py-3">
          <dt className="text-muted">수입</dt>
          <dd className="font-semibold text-income">{formatWon(income)}</dd>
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

function Remaining({ limit, spent, reserved, daysLeft, elapsed }: Omit<Props, "income" | "limit"> & { limit: number }) {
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
          {reserved > 0 && free >= 0 && <span className="block text-xs text-muted">나갈 돈 {formatWon(reserved)}은 빼고 계산했어요</span>}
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
