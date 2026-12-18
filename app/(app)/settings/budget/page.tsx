import { getAppContext } from "@/app/_lib/context";
import { monthKey, monthLabel } from "@/components/format";
import { PageHeader } from "@/components/page-header";
import { getMonthlyBudget } from "@/lib/db/queries";
import { BudgetForm } from "./budget-form";

export const metadata = { title: "월 예산 · 우리집 가계부" };

export default async function BudgetSettingsPage() {
  const { db, ledger } = await getAppContext();
  const month = monthKey();
  const { data: budget } = await getMonthlyBudget(db, ledger.id, `${month}-01`);
  return (
    <>
      <PageHeader title="월 예산" back="/settings" />
      <div className="rounded-2xl border border-line bg-surface p-4">
        <h2 className="mb-3 text-sm font-semibold">{monthLabel(month)} 예산</h2>
        <BudgetForm month={month} current={budget ? Number(budget.amount) : null} />
      </div>
    </>
  );
}
