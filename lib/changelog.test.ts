import { expect, it } from "vitest";
import { releases } from "./changelog";

it("최근 버전이 맨 위이고 버전이 겹치지 않는다", () => {
  const order = releases.map((r) => r.version.split(".").reduce((n, part) => n * 1000 + Number(part), 0));
  expect(order).toEqual([...new Set(order)].sort((a, b) => b - a));
  const dates = releases.map((r) => r.date);
  expect(dates).toEqual(dates.toSorted().reverse());
  expect(releases.every((r) => /^\d{4}-\d{2}-\d{2}$/.test(r.date) && r.changes.length > 0)).toBe(true);
});
