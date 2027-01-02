import { expect, it } from "vitest";
import { pieColor, pieSlices, visibleSide } from "./pie";

it("금액 비율대로 한 바퀴를 나눈다", () => {
  const slices = pieSlices([{ name: "가", amount: 3 }, { name: "나", amount: 1 }]);
  expect(slices.map((s) => (s.end - s.start) / (2 * Math.PI))).toEqual([0.75, 0.25]);
  expect(slices.at(-1)!.end - slices[0].start).toBeCloseTo(2 * Math.PI);
});
it("여섯 번째부터는 기타로 묶고 목록과 같은 색을 쓴다", () => {
  const slices = pieSlices([7, 6, 5, 4, 3, 2, 1].map((amount) => ({ name: `항목${amount}`, amount })));
  expect(slices).toHaveLength(6);
  expect(slices[5]).toMatchObject({ name: "기타 2개", amount: 3, color: pieColor(6) });
});
it("앞쪽 절반의 옆면만 보인다", () => {
  expect(visibleSide(-Math.PI / 2, 0)).toEqual([]);
  expect(visibleSide(-Math.PI / 2, 1.5 * Math.PI)).toEqual([[0, Math.PI]]);
  expect(visibleSide(1, 2)).toEqual([[1, 2]]);
});
