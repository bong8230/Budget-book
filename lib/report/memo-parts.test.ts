import { expect, it } from "vitest";
import { memoParts, splitMemoTime } from "./memo-parts";

it("메모에서 이름, 시간, 결제수단을 나눈다", () => {
  expect(memoParts("신한카드 · 20:15 · KB국민은행")).toEqual({ name: "신한카드", time: "20:15", payment: "KB국민은행" });
  expect(memoParts("무라 · 13:28")).toEqual({ name: "무라", time: "13:28", payment: null });
  expect(memoParts("물티슈 · 생활비 · 체크카드")).toEqual({ name: "물티슈", time: null, payment: "체크카드" });
  expect(memoParts("김가네 · 18:52 · 우리은행 · 식비/식사/간식")).toEqual({ name: "김가네", time: "18:52", payment: "우리은행" });
  expect(memoParts("월세 · 주거생활비/집세/관리비")).toEqual({ name: "월세", time: null, payment: null });
  expect(memoParts("꽃")).toEqual({ name: "꽃", time: null, payment: null });
  expect(memoParts("")).toEqual({ name: "", time: null, payment: null });
});

it("메모에서 시간만 떼어 낸다", () => {
  expect(splitMemoTime("신한카드 · 20:15 · KB국민은행")).toEqual({ memo: "신한카드 · KB국민은행", time: "20:15" });
  expect(splitMemoTime("무라 · 13:28")).toEqual({ memo: "무라", time: "13:28" });
  expect(splitMemoTime("20:15 약속")).toEqual({ memo: "20:15 약속", time: null });
});
