import { expect, it } from "vitest";
import { conditionCount, readFilter } from "./search";

it("잘못된 조건은 버리고 뒤바뀐 범위는 바로잡는다", () => {
  const f = readFilter({ q: [" 커피 ", "x"], from: "2027-02-01", to: "2027-01-01", type: "oops", category: "1; drop", payment: "none", min: "50,000", max: "1,000", repeat: "only" });
  expect(f).toEqual({ q: "커피", from: "2027-01-01", to: "2027-02-01", type: "", category: "", payment: "none", min: "1000", max: "50000", repeat: "only", author: "" });
  expect(conditionCount(f)).toBe(4);
});
it("없는 날짜와 빈 조건은 세지 않는다", () => {
  expect(conditionCount(readFilter({ from: "2027-02-30", min: "0", q: "커피" }))).toBe(0);
});
