import { getAppContext } from "@/app/_lib/context";
import { todayIso } from "@/components/format";
import { PageHeader } from "@/components/page-header";
import { MonthStartForm } from "./month-start-form";

export const metadata = { title: "달 시작일 · 우리집 가계부" };

export default async function MonthStartPage() {
  const { startDay } = await getAppContext();
  return (
    <>
      <PageHeader title="달 시작일" back="/settings?group=money" />
      <div className="rounded-2xl border border-line bg-surface p-4">
        <MonthStartForm current={startDay} today={todayIso()} />
      </div>
      <p className="mt-3 px-1 text-xs text-muted">
        홈, 내역, 예산, 리포트가 이 날짜부터 한 달로 계산돼요. 가계부 구성원 모두에게 적용되고, 저장된 내역과 예산 금액은 바뀌지 않아요.
      </p>
    </>
  );
}
