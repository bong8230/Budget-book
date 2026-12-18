import { expect, it } from "vitest";
import { memoParts } from "./memo-parts";

it("메모에서 이름, 시간, 결제수단을 나눈다", () => {
  expect(memoParts("신한카드 · 20:15 · KB국민은행")).toEqual({ name: "신한카드", time: "20:15", detail: "KB국민은행" });
  expect(memoParts("무라 · 13:28")).toEqual({ name: "무라", time: "13:28", detail: null });
  expect(memoParts("물티슈 · 생활비 · 체크카드")).toEqual({ name: "물티슈", time: null, detail: "체크카드" });
  expect(memoParts("꽃")).toEqual({ name: "꽃", time: null, detail: null });
  expect(memoParts("")).toEqual({ name: "", time: null, detail: null });
});
