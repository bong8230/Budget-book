import { expect, it } from "vitest";
import { entryParts, splitMemoTime } from "./memo-parts";

it("지출내역과 메모를 그대로 보여 준다", () => {
  expect(entryParts({ title: "가스비", memo: "코원에너지서비스" })).toEqual({ title: "가스비", memo: "코원에너지서비스", note: "코원에너지서비스", time: null, payment: null });
  expect(entryParts({ title: "꽃", memo: "" })).toMatchObject({ title: "꽃", note: null });
  expect(entryParts({ title: "다이소", memo: "다이소", merchant: "다이소" })).toMatchObject({ title: "다이소", note: null });
  expect(entryParts({ title: "", memo: "메모만" })).toMatchObject({ title: "메모만", note: null });
  expect(entryParts({ title: "", memo: "", merchant: "가게" }).title).toBe("가게");
  expect(entryParts({ title: "옷", memo: "하늘카드" })).toMatchObject({ note: "하늘카드", payment: null });
});

it("가져온 메모의 시간, 결제수단, 옛 분류는 목록에 메모로 보이지 않는다", () => {
  const same = { title: "김가네", note: null, time: "18:52", payment: "우리은행" };
  expect(entryParts({ title: "김가네", memo: "18:52 · 우리은행 · 식비/식사/간식" })).toMatchObject(same);
  expect(entryParts({ title: null, memo: "김가네 · 18:52 · 우리은행 · 식비/식사/간식" })).toMatchObject(same);
  expect(entryParts({ memo: "물티슈 · 생활비 · 체크카드" })).toMatchObject({ title: "물티슈", note: null, time: null, payment: "체크카드" });
  expect(entryParts({ title: "월세", memo: "주거생활비/집세/관리비" }).note).toBeNull();
  expect(entryParts({ title: "무라", memo: "13:28" })).toMatchObject({ note: null, time: "13:28" });
  expect(entryParts({ title: "월급", memo: "남편" }).note).toBe("남편");
  expect(entryParts({ title: "급여", memo: "아내 · 기타" }).note).toBeNull();
  expect(entryParts({ title: "마트", memo: "신용카드" }).payment).toBe("신용카드");
});

it("새로 쓴 메모는 기호가 들어가도 그대로 보여 준다", () => {
  for (const memo of ["교재 · 배송비", "부부/공동", "예약 · 18:30"]) expect(entryParts({ title: "책", memo })).toMatchObject({ note: memo, time: null });
});

it("메모 안의 시간을 떼어 낸다", () => {
  expect(splitMemoTime("20:15 · KB국민은행")).toEqual({ memo: "KB국민은행", time: "20:15" });
  expect(splitMemoTime("13:28")).toEqual({ memo: "", time: "13:28" });
  expect(splitMemoTime("예약 · 18:30")).toEqual({ memo: "예약 · 18:30", time: null });
  expect(splitMemoTime("20:15 약속")).toEqual({ memo: "20:15 약속", time: null });
});
