import { categoryChange, monthlyTotals } from "./index";
import { shiftMonth } from "@/components/format";
import type { Transaction } from "@/lib/db/types";

type Row = Pick<Transaction, "type" | "amount" | "occurred_on" | "category_id">;
const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;

/** 끝난 달의 결산 알림 문구. 지출이 없으면 null */
export function monthlySummary(rows: Row[], month: string, startDay: number, categories: Map<string, string>): { title: string; body: string } | null {
  const previous = shiftMonth(month, -1);
  const [before, now] = monthlyTotals(rows, [previous, month], startDay);
  if (now.expense <= 0) return null;
  const title = `${Number(month.slice(5))}월 결산: ${won(now.expense)} 썼어요`;
  if (before.expense <= 0) {
    const top = categoryChange(rows, month, previous, startDay).sort((a, b) => b.amount - a.amount)[0];
    return { title, body: `가장 많이 쓴 곳은 ${(top.categoryId && categories.get(top.categoryId)) || "미분류"} ${won(top.amount)}이에요.` };
  }
  const diff = now.expense - before.expense;
  const compared = diff === 0 ? "지난달과 똑같이 썼어요." : `지난달보다 ${won(Math.abs(diff))} ${diff > 0 ? "더" : "덜"} 썼어요.`;
  const grown = categoryChange(rows, month, previous, startDay)
    .filter((c) => c.change > 0 && c.categoryId && categories.has(c.categoryId))
    .sort((a, b) => b.change - a.change)[0];
  return { title, body: grown ? `${compared} 가장 많이 늘어난 곳은 ${categories.get(grown.categoryId!)} +${won(grown.change)}이에요.` : compared };
}
