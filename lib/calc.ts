export const OPERATORS = ["+", "-", "*", "/"] as const;
export type Operator = (typeof OPERATORS)[number];
export type CalcKey = "0" | "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9" | "00" | "del" | Operator;

export const MAX_AMOUNT = 9_999_999_999;
const isOperator = (c: string | undefined): c is Operator => OPERATORS.includes(c as Operator);

/** "12000+3500*2" 을 곱셈·나눗셈 먼저 계산한다. 끝에 남은 기호는 무시하고, 원 단위로 반올림한다. 0으로 나누면 0 */
export function evaluate(expr: string): number {
  const tokens = expr.match(/\d+|[+\-*/]/g) ?? [];
  if (isOperator(tokens.at(-1))) tokens.pop();
  if (!tokens.length) return 0;
  const terms = [Number(tokens[0])];
  for (let i = 1; i < tokens.length; i += 2) {
    const n = Number(tokens[i + 1]);
    if (tokens[i] === "+") terms.push(n);
    else if (tokens[i] === "-") terms.push(-n);
    else if (tokens[i] === "*") terms.push(terms.pop()! * n);
    else {
      if (n === 0) return 0;
      terms.push(terms.pop()! / n);
    }
  }
  return Math.max(0, Math.round(terms.reduce((a, b) => a + b, 0)));
}

/** 숫자판을 한 번 눌렀을 때의 식. 받을 수 없는 입력이면 그대로 둔다 */
export function pressKey(expr: string, key: CalcKey): string {
  if (key === "del") return expr.slice(0, -1);
  if (isOperator(key)) {
    if (!expr) return expr;
    return (isOperator(expr.at(-1)) ? expr.slice(0, -1) : expr) + key;
  }
  const current = /\d*$/.exec(expr)![0];
  const number = String(Number(current + key));
  // 맨 앞의 0은 쌓지 않는다. 빈 식에 0만 누르면 빈 식 그대로다
  const next = expr.slice(0, expr.length - current.length) + number;
  if (next === "0") return "";
  return next.length > 60 || Number(number) > MAX_AMOUNT || evaluate(next) > MAX_AMOUNT ? expr : next;
}

const SIGNS: Record<Operator, string> = { "+": "+", "-": "−", "*": "×", "/": "÷" };

/** 화면에 보일 식 "12,000 + 3,500". 계산이 없으면 빈 문자열 */
export function formatExpression(expr: string): string {
  if (!/[+\-*/]/.test(expr)) return "";
  return (expr.match(/\d+|[+\-*/]/g) ?? []).map((t) => (isOperator(t) ? SIGNS[t] : Number(t).toLocaleString("ko-KR"))).join(" ");
}
