import { expect, it } from "vitest";
import { evaluate, formatExpression, pressKey, type CalcKey } from "./calc";

const type = (keys: string, start = "") => (keys.split(" ") as CalcKey[]).reduce(pressKey, start);

it.each([
  ["12000+3500", 15500],
  ["45000/3", 15000],
  ["10000/3", 3333],
  ["1000+2000*3", 7000],
  ["10000-2000-3000", 5000],
  ["12000+", 12000],
  ["1000-5000", 0],
  ["1000/0", 0],
  ["", 0],
])("%s = %d", (expr, result) => expect(evaluate(expr)).toBe(result));

it("숫자판으로 식을 만든다", () => {
  expect(type("1 2 00 + 3 00")).toBe("1200+300");
  expect(type("0 00 5 00")).toBe("500"); // 앞의 0은 쌓지 않는다
  expect(type("5 + *")).toBe("5*"); // 기호를 바꾼다
  expect(type("+ 5")).toBe("5"); // 숫자 없이 기호로 시작하지 않는다
  expect(type("1 + 0 5")).toBe("1+5");
  expect(type("1 + 2 del del del")).toBe("");
  expect(type("00", "45200")).toBe("4520000"); // 수정할 때는 있던 금액에 이어 쓴다
});
it("한도를 넘는 입력은 받지 않는다", () => {
  expect(type("9", "9999999999")).toBe("9999999999");
  expect(type("* 9", "9999999999")).toBe("9999999999*");
});
it("식을 읽기 쉽게 보여 준다", () => {
  expect(formatExpression("12000+3500*")).toBe("12,000 + 3,500 ×");
  expect(formatExpression("12000")).toBe("");
});
