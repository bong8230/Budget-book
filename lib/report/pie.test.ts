import { expect, it } from "vitest";
import { pieColor, pieSlices, ringPath } from "./pie";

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
it("아주 작은 조각도 뒤집히지 않고, 절반이 넘는 조각은 먼 쪽으로 돈다", () => {
  const tiny = ringPath(0, 0.01, 70, 100, 4, 3).match(/-?[\d.]+,-?[\d.]+/g)!;
  expect(tiny[0]).toBe(tiny[2]); // 바깥쪽 시작과 끝이 한 점으로 모인다
  expect(ringPath(0, 5, 70, 100, 4, 3)).toContain("A96,96 0 1 1");
  expect(ringPath(0, 2, 70, 100, 4, 3)).toContain("A96,96 0 0 1");
});
