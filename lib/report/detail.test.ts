import { expect, it } from "vitest";
import { detailKey, detailUrl } from "./detail";

const row = { category_id: null as string | null, payment_method_id: null as string | null, title: "점심", memo: "", merchant: null };
const categories = new Map([["c1", "식비"]]);
const methods = new Map([["p1", "신한카드"]]);

it("카테고리는 id 로, 없거나 지워진 카테고리는 미분류로 묶는다", () => {
  expect(detailKey({ ...row, category_id: "c1" }, "category", categories, methods)).toBe("c1");
  expect(detailKey({ ...row, category_id: "gone" }, "category", categories, methods)).toBe("");
  expect(detailKey(row, "category", categories, methods)).toBe("");
});
it("결제수단은 이름으로, 없으면 예전 메모에 적힌 이름으로 묶는다", () => {
  expect(detailKey({ ...row, payment_method_id: "p1" }, "payment", categories, methods)).toBe("신한카드");
  expect(detailKey({ ...row, memo: "20:15 · 국민카드 · 식비/간식" }, "payment", categories, methods)).toBe("국민카드");
  expect(detailKey(row, "payment", categories, methods)).toBe("");
});
it("주소에 이름을 안전하게 넣는다", () => {
  const url = new URL(detailUrl("2026-12", "payment", "A&B 카드", "transactions"), "http://x");
  expect(Object.fromEntries(url.searchParams)).toEqual({ month: "2026-12", by: "payment", key: "A&B 카드", from: "transactions" });
});
