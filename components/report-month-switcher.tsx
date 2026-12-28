"use client";

import { useSearchParams } from "next/navigation";
import { MonthSwitcher } from "./month-switcher";

/** 달을 바꿔도 고른 나눠 보기 기준을 유지한다. 기준은 화면에서 바로 바뀌어서 서버가 만든 링크에는 담을 수 없다 */
export function ReportMonthSwitcher(props: { month: string; startDay: number; last: string }) {
  const by = useSearchParams().get("by");
  return <MonthSwitcher {...props} basePath="/reports" query={by === "payment" || by === "recurring" ? `by=${by}` : undefined} />;
}
