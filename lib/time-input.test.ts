import { describe, expect, it } from "vitest";
import { clockValue, parseTimeDigits, parseTimeInput } from "./time-input";

describe("시간 입력", () => {
  it.each([
    ["620", true, "18:20"], ["620", false, "06:20"], ["1820", false, "18:20"],
    ["0620", true, "06:20"], ["0", true, "00:00"], ["12", true, "12:00"],
    ["1200", false, "00:00"], ["9", true, "21:00"], ["2359", false, "23:59"],
  ] as const)("%s (%s) → %s", (digits, pm, expected) => {
    expect(clockValue(parseTimeDigits(digits, pm)!)).toBe(expected);
  });
  it.each(["960", "2500", "2400", "12345", "", "-1", "6:20"])("%s 거절", (digits) => {
    expect(parseTimeDigits(digits, false)).toBeNull();
  });
  it("기기 설정을 읽고 알 수 없는 값은 숫자판을 쓴다", () => {
    for (const mode of ["digits", "tap", "wheel"]) expect(parseTimeInput(mode)).toBe(mode);
    for (const value of [undefined, "old"]) expect(parseTimeInput(value)).toBe("digits");
  });
});
