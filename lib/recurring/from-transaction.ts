import type { RecurringItem, Transaction } from "@/lib/db/types";
import { entryParts } from "@/lib/report/memo-parts";
import { dueDates } from "@/lib/recurring";

type Named = Pick<Transaction, "title" | "memo" | "merchant">;

export function transactionName(tx: Named): string {
  return entryParts(tx).title.slice(0, 40);
}

const key = (tx: Named) => transactionName(tx).normalize("NFKC").toLowerCase().replace(/\s+/g, "");

/** 반복으로 등록할 만한 지출. 이름과 금액이 같으면 최근 것 하나만, 이미 할부·반복인 것은 뺀다 (txs 는 최근 순) */
export function pickableTransactions(txs: Transaction[], items: Pick<RecurringItem, "keyword">[], search = ""): Transaction[] {
  const plain = (text: string) => text.normalize("NFKC").toLowerCase().replace(/\s+/g, "");
  const registered = new Set(items.map((i) => key({ merchant: i.keyword, memo: "" })));
  const wanted = plain(search);
  const seen = new Set<string>();
  return txs.filter((tx) => {
    const name = key(tx);
    if (tx.type !== "expense" || !name || tx.recurring_item_id || tx.installment_plan_id || registered.has(name)) return false;
    if (!plain(`${tx.title ?? ""} ${tx.memo} ${tx.merchant ?? ""}`).includes(wanted)) return false;
    const id = `${name}|${tx.amount}`;
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}

/** 고른 내역으로 채운 매달 반복. 그 내역이 다시 등록되지 않도록 다음 달 같은 날(이미 지났으면 그다음)부터 시작한다 */
export function recurringFromTransaction(tx: Transaction, today: string): Partial<RecurringItem> & { name: string; start_date: string } {
  const day = Number(tx.occurred_on.slice(8));
  const schedule = { frequency: "monthly", start_date: tx.occurred_on, day_of_month: day, end_date: null, max_count: null } as RecurringItem;
  const until = `${Number(today.slice(0, 4)) + 2}-12-31`;
  const start = dueDates(schedule, tx.occurred_on, until).find((d) => d > tx.occurred_on && d >= today)!;
  const name = transactionName(tx);
  return { name, memo: entryParts(tx).note ?? "", keyword: name, type: tx.type, amount: Number(tx.amount), category_id: tx.category_id, payment_method_id: tx.payment_method_id, start_date: start };
}
