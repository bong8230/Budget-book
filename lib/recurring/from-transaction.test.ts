import { describe, expect, it } from "vitest";
import type { Transaction } from "@/lib/db/types";
import { pickableTransactions, recurringFromTransaction } from "./from-transaction";

const tx = (over: Partial<Transaction>) => ({ id: "t", type: "expense", amount: 1000, occurred_on: "2026-12-05", memo: "", merchant: null, category_id: "c", payment_method_id: "p", ...over }) as Transaction;

describe("내역에서 반복 만들기", () => {
  it("중복, 수입, 이름 없는 것, 이미 등록한 것은 빼고 검색한다", () => {
    const txs = [
      tx({ id: "1", memo: "월세 · 주거비 · 체크카드" }),
      tx({ id: "2", memo: "월세" }),
      tx({ id: "3", memo: "월세", amount: 2000 }),
      tx({ id: "4", memo: "급여", type: "income" }),
      tx({ id: "5" }),
      tx({ id: "6", merchant: "넷플릭스" }),
      tx({ id: "7", memo: "헬스장" }),
      tx({ id: "8", memo: "냉장고 (1/3)", installment_plan_id: "x" }),
    ];
    const items = [{ keyword: "넷플릭스" }];
    expect(pickableTransactions(txs, items).map((t) => t.id)).toEqual(["1", "3", "7"]);
    expect(pickableTransactions(txs, items, "헬스 장").map((t) => t.id)).toEqual(["7"]);
  });

  it("고른 내역과 겹치지 않게 다음 회차부터 시작한다", () => {
    const start = (occurred_on: string, today: string) => recurringFromTransaction(tx({ occurred_on, memo: "월세" }), today).start_date;
    expect(start("2026-12-05", "2026-12-19")).toBe("2027-01-05");
    expect(start("2026-12-19", "2026-12-19")).toBe("2027-01-19");
    expect(start("2026-11-25", "2026-12-19")).toBe("2026-12-25");
    expect(start("2026-11-19", "2026-12-19")).toBe("2026-12-19");
    expect(start("2027-01-31", "2027-02-01")).toBe("2027-02-28");
  });

  it("이름, 금액, 분류, 결제수단을 채운다", () => {
    expect(recurringFromTransaction(tx({ memo: "월세 · 주거비" }), "2026-12-19")).toMatchObject({ name: "월세", keyword: "월세", amount: 1000, category_id: "c", payment_method_id: "p" });
  });
});
