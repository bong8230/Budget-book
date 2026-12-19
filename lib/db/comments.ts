import type { SupabaseClient } from "@supabase/supabase-js";

export type TransactionComment = { id: string; transaction_id: string; sender_id: string; body: string; created_at: string };

export async function addComment(db: SupabaseClient, transactionId: string, body: string) {
  const { data, error } = await db.rpc("add_transaction_comment", { target_transaction: transactionId, message: body });
  return { data: data as string | null, error };
}

/** 오래된 것부터. 아주 많으면 최근 200개만 */
export async function listComments(db: SupabaseClient, transactionId: string) {
  const { data, error } = await db
    .from("transaction_comments")
    .select("id,transaction_id,sender_id,body,created_at")
    .eq("transaction_id", transactionId)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(200)
    .returns<TransactionComment[]>();
  return { data: data?.toReversed() ?? null, error };
}

/** 내역마다 댓글이 몇 개인지. 목록에 표시하는 용도라 최근 1000개까지만 센다 */
export async function countComments(db: SupabaseClient, ledgerId: string): Promise<Map<string, number>> {
  const { data } = await db.from("transaction_comments").select("transaction_id").eq("ledger_id", ledgerId).order("created_at", { ascending: false }).limit(1000);
  const counts = new Map<string, number>();
  for (const { transaction_id } of data ?? []) counts.set(transaction_id, (counts.get(transaction_id) ?? 0) + 1);
  return counts;
}
