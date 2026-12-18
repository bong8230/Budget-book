"use client";

import { useActionState, useState } from "react";
import { monthLabel } from "@/components/format";
import { MAX_MONTH_START_DAY, periodLabel, periodOf, periodRange } from "@/lib/period";
import { setMonthStartDayAction } from "./actions";

export function MonthStartForm({ current, today }: { current: number; today: string }) {
  const [state, action, pending] = useActionState(setMonthStartDayAction, undefined);
  const [day, setDay] = useState(current);
  const month = periodOf(today, day);

  return (
    <form action={action} className="space-y-3">
      {/* 제출 후 React 가 폼을 초기화해도 고른 값이 남도록 값은 hidden 으로 보낸다 */}
      <input type="hidden" name="day" value={day} />
      <div className="flex items-center gap-2">
        <label htmlFor="month-start-day" className="flex-1 text-sm">
          매달 시작하는 날
        </label>
        <select
          id="month-start-day"
          value={day}
          onChange={(e) => setDay(Number(e.target.value))}
          className="h-11 rounded-xl border border-line bg-bg px-3 outline-none focus:border-accent"
        >
          {Array.from({ length: MAX_MONTH_START_DAY }, (_, i) => i + 1).map((d) => (
            <option key={d} value={d}>
              {d}일
            </option>
          ))}
        </select>
        <button type="submit" disabled={pending} className="h-11 rounded-xl bg-accent px-4 font-semibold text-accent-ink disabled:opacity-50">
          저장
        </button>
      </div>
      <p className="tabular rounded-xl bg-surface-2 p-3 text-sm">
        이번 달 ({monthLabel(month)}): <b>{periodLabel(periodRange(month, day))}</b>
      </p>
      {state?.error && <p className="text-sm text-expense">{state.error}</p>}
      {state && !state.error && !pending && <p className="text-sm text-accent">저장했어요</p>}
    </form>
  );
}
