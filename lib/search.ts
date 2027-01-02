export type SearchFilter = {
  q: string;
  from: string;
  to: string;
  type: "" | "expense" | "income" | "transfer";
  /** 카테고리 id. "none" 은 미분류 */
  category: string;
  /** 결제수단 id. "none" 은 정하지 않은 것 */
  payment: string;
  min: string;
  max: string;
  repeat: "" | "only" | "without";
  author: string;
};
type Params = Record<string, string | string[] | undefined>;

const DAY = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const ID = /^[0-9a-f]{8}-([0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
/** 2월 30일처럼 없는 날짜는 DB 가 거절하므로 미리 거른다 */
const realDay = (value: string) => (DAY.test(value) && new Date(`${value}T00:00:00Z`).toISOString().startsWith(value) ? value : "");

/** 주소의 조건을 읽는다. 잘못된 값은 없는 것으로 보고, 뒤바뀐 기간과 금액은 바로잡는다 */
export function readFilter(params: Params): SearchFilter {
  const text = (name: string) => {
    const value = params[name];
    return ((Array.isArray(value) ? value[0] : value) ?? "").trim();
  };
  const one = <T extends string>(value: string, allowed: readonly T[]): T | "" => allowed.find((a) => a === value) ?? "";
  const key = (name: string) => (ID.test(text(name)) || text(name) === "none" ? text(name).toLowerCase() : "");
  const won = (name: string) => text(name).replace(/[^\d]/g, "").slice(0, 12).replace(/^0+/, "");
  let [from, to] = [realDay(text("from")), realDay(text("to"))];
  if (from && to && from > to) [from, to] = [to, from];
  let [min, max] = [won("min"), won("max")];
  if (min && max && Number(min) > Number(max)) [min, max] = [max, min];
  return {
    q: text("q").slice(0, 100),
    from,
    to,
    type: one(text("type"), ["expense", "income", "transfer"] as const),
    category: key("category"),
    payment: key("payment"),
    min,
    max,
    repeat: one(text("repeat"), ["only", "without"] as const),
    author: ID.test(text("author")) ? text("author") : "",
  };
}

/** 검색어 말고 고른 조건의 수. 기간과 금액은 양 끝을 하나로 센다 */
export function conditionCount(f: SearchFilter): number {
  return [f.from || f.to, f.type, f.category, f.payment, f.min || f.max, f.repeat, f.author].filter(Boolean).length;
}
