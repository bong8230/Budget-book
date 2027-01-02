import type { Transaction } from "@/lib/db/types";
import { entryParts } from "./memo-parts";

export type DetailBy = "category" | "payment";
type Row = Pick<Transaction, "category_id" | "payment_method_id" | "title" | "memo" | "merchant">;

/** 리포트에서 묶는 기준: 카테고리 id 또는 결제수단 이름. 정하지 않았으면 빈 문자열 */
export function detailKey(t: Row, by: DetailBy, categories: Map<string, string>, methods: Map<string, string>): string {
  if (by === "category") return t.category_id && categories.has(t.category_id) ? t.category_id : "";
  return (t.payment_method_id && methods.get(t.payment_method_id)) || entryParts(t).payment || "";
}

/** general: 반복 결제를 뺀 일반 지출만. 그 달, 그 카테고리(결제수단, 반복 결제)의 지출 목록 */
export function detailUrl(month: string, by: DetailBy | "recurring", key: string, from?: "transactions" | "general"): string {
  return `/reports/detail?${new URLSearchParams({ month, by, key, ...(from === "general" ? { kind: from } : from ? { from } : {}) })}`;
}
