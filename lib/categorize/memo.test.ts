import { describe, expect, it } from "vitest";
import { normalizeMerchant } from "./dictionary";
import { memoHistory, suggestForMemo, titleHistory, usualMemo } from "./memo";

const categories = (["식비", "카페·간식", "생활", "교통", "주거·통신", "의료", "경조사", "쇼핑"] as const).map((name) => ({ id: name, name, type: "expense" as const }));
const suggest = (memo: string, history = {}) => suggestForMemo(memo, "expense", categories, history)?.name ?? null;

describe("메모로 카테고리 추천", () => {
  it.each([
    ["티슈", "생활"], ["물티슈", "생활"], ["기저귀 2팩", "생활"], ["프린트카페", "생활"],
    ["수원 서서 갈비", "식비"], ["꽃갈비", "식비"], ["꽃게탕", "식비"], ["바지락칼국수", "식비"], ["떡볶이", "식비"], ["점심", "식비"],
    ["커피", "카페·간식"], ["점심 커피", "카페·간식"], ["붕어빵", "카페·간식"],
    ["꽃", "경조사"], ["엄마 생일선물", "경조사"],
    ["주차비", "교통"], ["가스비", "주거·통신"], ["소아과", "의료"], ["시윤이 옷", "쇼핑"], ["옷걸이", "생활"],
    ["", null], ["모르는 것", null],
  ])("%s → %s", (memo, expected) => expect(suggest(memo)).toBe(expected));

  it("우리 집 기록이 사전보다 먼저다", () => {
    const history = memoHistory([
      { memo: "마트 · 생활비 · 신용카드", category_id: "생활" },
      { memo: "마트", category_id: "식비" },
      { memo: "마트", category_id: "생활" },
      { memo: "물티슈", category_id: null },
    ]);
    expect(history).toEqual({ 마트: "생활" });
    expect(suggest("마트", history)).toBe("생활");
    expect(suggest("마트")).toBe("식비");
  });

  it("수입·이체에는 지출 카테고리를 추천하지 않는다", () => {
    expect(suggestForMemo("커피", "income", categories)).toBeNull();
    expect(suggestForMemo("커피", "transfer", categories)).toBeNull();
    expect(suggestForMemo("constructor", "expense", categories)).toBeNull();
  });

  it("물건 이름은 가게 이름을 합치는 데 쓰지 않는다", () => {
    expect(normalizeMerchant("갈비천국강남점")).not.toBe("갈비");
  });
});

describe("지출내역별로 늘 적던 메모", () => {
  it("최근 3번이 같을 때만 채우고, 자주 쓴 이름부터 추천한다", () => {
    const row = (title: string, memo: string) => ({ title, memo, category_id: null });
    const { titles, memos } = titleHistory([
      row("가스비", "코원"), row("편의점", "GS25"), row("가스비", "코원"), row("편의점", "CU"), row("가스비", "코원"), row("가스비", "옛 회사"), row("쿠팡", "생활비 · 신용카드"), row("", ""),
    ]);
    expect(titles).toEqual(["가스비", "편의점", "쿠팡"]);
    expect(usualMemo("가스 비", memos)).toBe("코원");
    expect(usualMemo("편의점", memos)).toBe("");
    expect(usualMemo("쿠팡", memos)).toBe("");
    expect(usualMemo("constructor", memos)).toBe("");
  });

  it("상호명으로도 카테고리를 찾는다", () => {
    expect(memoHistory([{ title: "가스비", memo: "코원", category_id: "주거" }])).toEqual({ 가스비: "주거", 코원: "주거" });
  });
});
