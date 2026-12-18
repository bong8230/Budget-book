import type { SupabaseClient } from "@supabase/supabase-js";
import type { Transaction } from "./types";

type TrashEntry = {
  id: string;
  data: Transaction;
  deleted_by: string | null;
  deleted_at: string;
};

export function trashTransaction(db: SupabaseClient, id: string) {
  return db.rpc("trash_transaction", { id });
}

export async function listTrash(db: SupabaseClient, ledgerId: string, page: number) {
  const pageSize = 30;
  const offset = (page - 1) * pageSize;
  const { data, error } = await db
    .from("transaction_trash")
    .select("id,data,deleted_by,deleted_at")
    .eq("ledger_id", ledgerId)
    .order("deleted_at", { ascending: false })
    .order("id")
    .range(offset, offset + pageSize)
    .returns<TrashEntry[]>();
  if (error) throw error;
  return { entries: data.slice(0, pageSize), hasNext: data.length > pageSize };
}

export function remainingDays(deletedAt: string, now: number) {
  return Math.max(0, Math.ceil(30 - (now - Date.parse(deletedAt)) / 86_400_000));
}
