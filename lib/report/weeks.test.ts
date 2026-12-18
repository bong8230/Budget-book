import { describe, expect, it } from "vitest";
import { monthWeeks } from "./weeks";

describe("monthWeeks", () => {
  // 2026-12-01 은 화요일
  it("주마다 그 주 지출과 월초부터의 누적을 계산한다", () => {
    const weeks = monthWeeks(
      "2026-12",
      new Map([
        ["2026-12-01", 1_000],
        ["2026-12-05", 2_000],
        ["2026-12-06", 4_000],
        ["2026-12-31", 8_000],
      ]),
    );
    expect(weeks.map((w) => [w.spent, w.cumulative])).toEqual([
      [3_000, 3_000],
      [4_000, 7_000],
      [0, 7_000],
      [0, 7_000],
      [8_000, 15_000],
    ]);
  });

  it("주는 일요일에 시작하고 다른 달 칸은 비운다", () => {
    const weeks = monthWeeks("2026-12", new Map());
    expect(weeks[0].days).toEqual([null, null, "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05"]);
    expect(weeks.at(-1)!.days).toEqual(["2026-12-27", "2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", null, null]);
  });

  it("달 시작일이 25일이면 지난달 25일부터 이번 달 24일까지 센다", () => {
    const weeks = monthWeeks("2026-12", new Map([["2026-11-24", 1], ["2026-11-25", 10], ["2026-12-24", 100], ["2026-12-25", 1_000]]), 25);
    const days = weeks.flatMap((w) => w.days).filter(Boolean);
    expect([days[0], days.at(-1), days.length]).toEqual(["2026-11-25", "2026-12-24", 30]);
    expect(weeks[0].days.indexOf("2026-11-25")).toBe(3); // 수요일
    expect(weeks.at(-1)!.cumulative).toBe(110);
  });

  it("다른 달 지출은 더하지 않는다", () => {
    const weeks = monthWeeks("2026-12", new Map([["2026-11-30", 5_000], ["2027-01-01", 5_000]]));
    expect(weeks.at(-1)!.cumulative).toBe(0);
  });
});
