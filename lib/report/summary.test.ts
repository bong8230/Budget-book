import { expect, it } from "vitest";
import { monthlySummary } from "./summary";

const names = new Map([["food", "식비"], ["shop", "쇼핑"]]);
const row = (occurred_on: string, amount: number, category_id: string | null, type: "expense" | "income" = "expense") => ({ occurred_on, amount, category_id, type });

it("지난달과 비교하고 가장 많이 늘어난 카테고리를 알려 준다", () => {
  const rows = [row("2026-11-03", 10000, "food"), row("2026-11-04", 50000, "shop"), row("2026-12-03", 30000, "food"), row("2026-12-31", 20000, "shop"), row("2026-12-05", 900000, null, "income")];
  expect(monthlySummary(rows, "2026-12", 1, names)).toEqual({ title: "12월 결산: 50,000원 썼어요", body: "지난달보다 10,000원 덜 썼어요. 가장 많이 늘어난 곳은 식비 +20,000원이에요." });
});
it("지난달 지출이 없으면 가장 많이 쓴 곳을, 이번 달 지출이 없으면 보내지 않는다", () => {
  expect(monthlySummary([row("2026-12-03", 30000, "food")], "2026-12", 1, names)?.body).toBe("가장 많이 쓴 곳은 식비 30,000원이에요.");
  expect(monthlySummary([row("2026-11-03", 30000, "food")], "2026-12", 1, names)).toBeNull();
});
it("달 시작일을 따른다", () => {
  expect(monthlySummary([row("2026-11-25", 1000, "food"), row("2026-12-25", 5000, "food")], "2026-12", 25, names)?.title).toBe("12월 결산: 1,000원 썼어요");
});
