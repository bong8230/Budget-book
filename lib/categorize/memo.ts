import type { Category } from "@/lib/db/types";
import { entryParts } from "@/lib/report/memo-parts";
import { dictionaryCategory } from "./dictionary";

type CategoryLike = Pick<Category, "id" | "name" | "type">;

/** 가져온 내역의 메모는 "물티슈 · 생활비 · 체크카드"처럼 뒤에 다른 정보가 붙는다. 맨 앞만 비교한다 */
function memoKey(memo: string): string {
  return memo.split(" · ")[0].normalize("NFKC").toLowerCase().replace(/\s+/g, "");
}

type HistoryRow = { title?: string | null; memo: string; merchant?: string | null; category_id: string | null };

/** 지출내역이나 메모별로 가장 많이 넣은 카테고리. 횟수가 같으면 최근 것 (rows 는 최근 순) */
export function memoHistory(rows: HistoryRow[]): Record<string, string> {
  const votes = new Map<string, Map<string, number>>();
  for (const row of rows) {
    const { title, note } = entryParts(row);
    const { category_id } = row;
    for (const key of new Set([memoKey(title), memoKey(note ?? "")])) {
      if (!key || !category_id) continue;
      const counts = votes.get(key) ?? new Map<string, number>();
      counts.set(category_id, (counts.get(category_id) ?? 0) + 1);
      votes.set(key, counts);
    }
  }
  return Object.fromEntries([...votes].map(([key, counts]) => [key, [...counts].reduce((best, next) => (next[1] > best[1] ? next : best))[0]]));
}

/** 자주 쓴 지출내역과, 그때 적은 메모. 최근 3번의 메모가 모두 같을 때만 다시 채워 준다 (편의점처럼 매번 다르면 비워 둔다) */
export function titleHistory(rows: HistoryRow[]): { titles: string[]; memos: Record<string, string> } {
  const seen = new Map<string, { title: string; notes: string[]; count: number }>();
  for (const row of rows) {
    const { title, note } = entryParts(row);
    const key = memoKey(title);
    if (!key) continue;
    const entry = seen.get(key) ?? { title, notes: [], count: 0 };
    entry.count++;
    if (entry.count <= 3) entry.notes.push(note ?? "");
    seen.set(key, entry);
  }
  const memos = [...seen].flatMap(([key, { notes }]) => (notes[0] && notes.every((n) => n === notes[0]) ? [[key, notes[0]] as const] : []));
  return { titles: [...seen.values()].sort((a, b) => b.count - a.count).slice(0, 100).map((e) => e.title), memos: Object.fromEntries(memos) };
}

/** 이 지출내역에 늘 같이 적던 메모 */
export function usualMemo(title: string, memos: Record<string, string> = {}): string {
  const key = memoKey(title);
  return Object.hasOwn(memos, key) ? memos[key] : "";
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
