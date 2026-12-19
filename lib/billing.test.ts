import { describe, expect, it } from "vitest";
import { billedAmount, upcomingBillings } from "./billing";

describe("upcomingBillings", () => {
  it("14일 결제, 말일 마감: 전달 1일~말일", () => {
    expect(upcomingBillings("2026-12-19", 14, 31)).toEqual([{ payOn: "2027-01-14", from: "2026-12-01", to: "2026-12-31", open: true }]);
  });
  it("이용 기간이 끝난 결제와 지금 쓰는 결제를 함께 준다", () => {
    expect(upcomingBillings("2027-01-05", 14, 31)).toEqual([
      { payOn: "2027-01-14", from: "2026-12-01", to: "2026-12-31", open: false },
      { payOn: "2027-02-14", from: "2027-01-01", to: "2027-01-31", open: true },
    ]);
  });
  it("마감일이 결제일보다 앞이면 같은 달, 뒤면 전달에 끝난다", () => {
    expect(upcomingBillings("2026-12-05", 25, 11)[0]).toMatchObject({ payOn: "2026-12-25", from: "2026-11-12", to: "2026-12-11" });
    expect(upcomingBillings("2026-12-01", 1, 17)[0]).toMatchObject({ payOn: "2026-12-01", from: "2026-10-18", to: "2026-11-17" });
  });
  it("짧은 달은 말일로 맞추고 하루도 빠지거나 겹치지 않는다", () => {
    expect(upcomingBillings("2027-03-01", 14, 31)[0]).toMatchObject({ from: "2027-02-01", to: "2027-02-28" });
    for (const [pay, cut] of [[14, 31], [15, 1], [31, 30], [5, 21], [1, 17], [30, 15]]) {
      const ends = new Map<string, string>();
      for (let d = Date.UTC(2027, 0, 1); d < Date.UTC(2028, 5, 1); d += 86_400_000)
        for (const b of upcomingBillings(new Date(d).toISOString().slice(0, 10), pay, cut)) ends.set(b.from, b.to);
      const periods = [...ends].sort();
      for (let i = 1; i < periods.length; i++) expect(Date.parse(periods[i][0]) - Date.parse(periods[i - 1][1]), `${pay}/${cut}`).toBe(86_400_000);
    }
  });
});

it("그 카드의 이용 기간 지출만 더한다", () => {
  const b = upcomingBillings("2026-12-19", 14, 31)[0];
  const row = { type: "expense", amount: 1000, occurred_on: "2026-12-01", payment_method_id: "a" };
  expect(billedAmount([row, { ...row, occurred_on: "2026-12-31" }, { ...row, occurred_on: "2026-11-30" }, { ...row, payment_method_id: "b" }, { ...row, type: "transfer" }], "a", b)).toBe(2000);
});
