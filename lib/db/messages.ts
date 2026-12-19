import type { SupabaseClient } from '@supabase/supabase-js';

export type LedgerMessage = {
  id: string;
  ledger_id: string;
  sender_id: string;
  body: string;
  created_at: string;
};

export async function sendMessage(db: SupabaseClient, ledgerId: string, body: string) {
  const { data, error } = await db.rpc('send_ledger_message', { target_ledger: ledgerId, message: body });
  return { data: data as string | null, error };
}

/** 30일이 지난 것은 다음에 보낼 때 지워지므로, 그 전에도 보이지 않게 거른다 */
export async function listMessages(db: SupabaseClient, ledgerId: string, limit = 20) {
  return db.from('ledger_messages').select('id,ledger_id,sender_id,body,created_at')
    .eq('ledger_id', ledgerId).gte('created_at', new Date(Date.now() - 30 * 86_400_000).toISOString()).order('created_at', { ascending: false }).order('id', { ascending: false })
    .limit(limit).returns<LedgerMessage[]>();
}
