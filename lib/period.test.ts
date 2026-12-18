import { describe, expect, it } from "vitest";
import { normalizeStartDay, periodLabel, periodOf, periodRange } from "./period";

describe("달 시작일", () => {
  it("1일이면 달력의 한 달과 같다", () => {
    expect(periodRange("2026-12")).toEqual({ from: "2026-12-01", to: "2026-12-31", end: "2027-01-01" });
    expect(periodRange("2028-02").to).toBe("2028-02-29");
    expect(periodOf("2026-12-31")).toBe("2026-12");
  });

  it("25일이면 12월은 11월 25일부터 12월 24일까지다", () => {
    expect(periodRange("2026-12", 25)).toEqual({ from: "2026-11-25", to: "2026-12-24", end: "2026-12-25" });
    expect(periodLabel(periodRange("2026-12", 25))).toBe("11월 25일 ~ 12월 24일");
    expect(periodOf("2026-12-24", 25)).toBe("2026-12");
    expect(periodOf("2026-12-25", 25)).toBe("2027-01");
    expect(periodRange("2027-01", 25).from).toBe("2026-12-25");
  });

  it("5일이면 12월은 12월 5일부터 1월 4일까지다", () => {
    expect(periodRange("2026-12", 5)).toEqual({ from: "2026-12-05", to: "2027-01-04", end: "2027-01-05" });
    expect(periodOf("2027-01-04", 5)).toBe("2026-12");
    expect(periodOf("2027-01-05", 5)).toBe("2027-01");
  });

  it("모든 시작일에서 2년 동안 빠지거나 겹치는 날이 없다", () => {
    for (let start = 1; start <= 28; start++) {
      for (let t = Date.UTC(2027, 0, 1); t < Date.UTC(2029, 0, 1); t += 86_400_000) {
        const d = new Date(t).toISOString().slice(0, 10);
        const { from, to } = periodRange(periodOf(d, start), start);
        if (d < from || d > to) throw new Error(`${start}일 ${d}: ${from}~${to}`);
      }
    }
  });

  it("잘못된 시작일은 1일로 본다", () => {
    for (const v of [undefined, null, 0, 29, 1.5, "x"]) expect(normalizeStartDay(v)).toBe(1);
    expect(normalizeStartDay(25)).toBe(25);
  });
});
