import { expect, it } from "vitest";
import { cancelCandidates } from "./cancel";

const pay = (id: string, extra = {}) => ({ id, amount: 4500, merchant: null as string | null, title: null, memo: "", payment_method_id: null as string | null, ...extra });
const cancel = { amount: 4500, merchant: "행복 상점", payment_method_id: "card" };
const ids = (c: typeof cancel | (Omit<typeof cancel, "merchant"> & { merchant: null }), list: ReturnType<typeof pay>[]) => cancelCandidates(c, list).map((p) => p.id);

it("가게가 같은 결제가 있으면 그것만 고른다", () => {
  expect(ids(cancel, [pay("no-name"), pay("shop", { merchant: "행복상점" }), pay("memo", { memo: "행복 상점 강남점" })])).toEqual(["shop", "memo"]);
});
it("금액, 결제수단, 가게가 다르면 고르지 않는다", () => {
  expect(ids(cancel, [pay("amount", { amount: 4400 }), pay("card", { merchant: "행복상점", payment_method_id: "other" }), pay("shop", { merchant: "다른가게" })])).toEqual([]);
});
it("가게를 모르면 금액이 같은 결제를 3건까지 보여 준다", () => {
  expect(ids({ ...cancel, merchant: null }, ["a", "b", "c", "d"].map((id) => pay(id, { merchant: "가게" })))).toEqual(["a", "b", "c"]);
  expect(ids(cancel, [pay("no-name")])).toEqual(["no-name"]);
});
it("취소한 날보다 나중에 한 결제는 고르지 않는다", () => {
  const list = [pay("later", { merchant: "행복상점", occurred_on: "2026-12-10" }), pay("same-day", { merchant: "행복상점", occurred_on: "2026-12-01" })];
  expect(cancelCandidates({ ...cancel, occurred_on: "2026-12-01" }, list).map((p) => p.id)).toEqual(["same-day"]);
});
