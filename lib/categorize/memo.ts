import type { Category } from "@/lib/db/types";
import { dictionaryCategory } from "./dictionary";

type CategoryLike = Pick<Category, "id" | "name" | "type">;

/** 가져온 내역의 메모는 "물티슈 · 생활비 · 체크카드"처럼 뒤에 다른 정보가 붙는다. 맨 앞만 비교한다 */
function memoKey(memo: string): string {
  return memo.split(" · ")[0].normalize("NFKC").toLowerCase().replace(/\s+/g, "");
}

/** 같은 메모를 가장 많이 넣은 카테고리. 횟수가 같으면 최근 것 (rows 는 최근 순) */
export function memoHistory(rows: { memo: string; category_id: string | null }[]): Record<string, string> {
  const votes = new Map<string, Map<string, number>>();
  for (const { memo, category_id } of rows) {
    const key = memoKey(memo);
    if (!key || !category_id) continue;
    const counts = votes.get(key) ?? new Map<string, number>();
    counts.set(category_id, (counts.get(category_id) ?? 0) + 1);
    votes.set(key, counts);
  }
  return Object.fromEntries([...votes].map(([key, counts]) => [key, [...counts].reduce((best, next) => (next[1] > best[1] ? next : best))[0]]));
}

/** 입력 중인 메모에 어울리는 카테고리. 우리 집 기록 → 사전 순서 */
export function suggestForMemo<T extends CategoryLike>(memo: string, type: string, categories: T[], history: Record<string, string> = {}): T | null {
  const key = memoKey(memo);
  if (!key) return null;
  const possible = categories.filter((c) => c.type === type);
  const past = Object.hasOwn(history, key) ? possible.find((c) => c.id === history[key]) : undefined;
  if (past) return past;
  const id = dictionaryCategory(memo, null, possible);
  return possible.find((c) => c.id === id) ?? null;
}
