import { getAppContext } from "@/app/_lib/context";
import { currentMonth, monthLabel } from "@/components/format";
import { PageHeader } from "@/components/page-header";
import { periodLabel, periodRange } from "@/lib/period";
import { getMonthlyBudget } from "@/lib/db/queries";
import { BudgetForm } from "./budget-form";

export const metadata = { title: "월 예산 · 우리집 가계부" };

export default async function BudgetSettingsPage() {
  const { db, ledger, startDay } = await getAppContext();
  const month = currentMonth(startDay);
  const { data: budget } = await getMonthlyBudget(db, ledger.id, `${month}-01`);
  return (
    <>
      <PageHeader title="월 예산" back="/settings?group=money" />
      <div className="rounded-2xl border border-line bg-surface p-4">
        <h2 className="mb-3 text-sm font-semibold">
          {monthLabel(month)} 예산
          {startDay > 1 && <span className="font-normal text-muted"> ({periodLabel(periodRange(month, startDay))})</span>}
        </h2>
        <BudgetForm month={month} current={budget ? Number(budget.amount) : null} />
      </div>
    </>
  );
}
