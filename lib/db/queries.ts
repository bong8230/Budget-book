import type { SearchFilter } from '@/lib/search';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Category, ImportItem, TransactionType, Transaction, PaymentMethod, Rule, RecurringItem, InstallmentPlan, InstallmentStatus, JoinRequest, MyJoinRequest } from '@/lib/db/types';
import { recurringStatus, recurringSuggestions, type SkippedDate } from '@/lib/recurring';
import { periodRange } from '@/lib/period';
import { isCancellation } from '@/lib/import/cancel';
import { readPending } from '@/lib/import/parse';
import { monthKey, shiftMonth, todayIso } from '@/components/format';
import { normalizeMerchant } from '@/lib/categorize/dictionary';

export async function merchantCategoryHistory(db: SupabaseClient, ledgerId: string): Promise<Map<string, string>> {
  const today = todayIso();
  const cutoff = new Date(today + 'T00:00:00Z');
  cutoff.setUTCFullYear(cutoff.getUTCFullYear() - 1);
  const counts = new Map<string, Map<string, { count: number; latest: number }>>();
  let sequence = 0;
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await db.from('transactions').select('merchant,category_id')
      .eq('ledger_id', ledgerId).not('merchant', 'is', null).not('category_id', 'is', null)
      .gte('occurred_on', cutoff.toISOString().slice(0, 10)).lte('occurred_on', today)
      .order('occurred_on', { ascending: false }).order('created_at', { ascending: false })
      .order('id', { ascending: false }).range(offset, offset + 999);
    if (error) throw error;
    for (const row of data ?? []) {
      const key = normalizeMerchant(row.merchant);
      if (!key) continue;
      const votes = counts.get(key) ?? new Map<string, { count: number; latest: number }>();
      const vote = votes.get(row.category_id) ?? { count: 0, latest: sequence++ };
      vote.count++;
      votes.set(row.category_id, vote);
      counts.set(key, votes);
    }
    if (!data || data.length < 1000) break;
  }
  const winners = new Map<string, string>();
  for (const [key, votes] of counts) {
    const [id] = [...votes].sort(([, a], [, b]) => b.count - a.count || a.latest - b.latest)[0];
    winners.set(key, id);
  }
  return winners;
}
export async function listLedgers(db: SupabaseClient) { return db.from('ledgers').select('*').order('created_at'); }
export async function getMyLedger(db: SupabaseClient) { return db.from('ledgers').select('*').order('created_at').limit(1).maybeSingle(); }
/** 화면마다 부르므로 멤버까지 한 번에 읽는다 */
export async function getMyLedgerWithMembers(db: SupabaseClient) { return db.from('ledgers').select('*, ledger_members(*)').order('created_at').limit(1).maybeSingle(); }
export async function createLedger(db: SupabaseClient, name: string) { return db.rpc('create_ledger', { ledger_name: name }); }
export async function createInvite(db: SupabaseClient, ledgerId: string) { return db.rpc('create_invite', { target_ledger: ledgerId }); }
export async function joinLedger(db: SupabaseClient, code: string) { return db.rpc('join_ledger', { invite_code: code }); }
export async function requestJoin(db: SupabaseClient, code: string, name: string) { return db.rpc('request_join', { invite_code: code, display_name: name }); }
export async function approveJoin(db: SupabaseClient, id: string) { return db.rpc('approve_join', { request_id: id }); }
export async function rejectJoin(db: SupabaseClient, id: string) { return db.rpc('reject_join', { request_id: id }); }
export async function getMyJoinRequest(db: SupabaseClient): Promise<MyJoinRequest | null> {
  const { data, error } = await db.rpc('my_join_request').maybeSingle();
  if (error) throw error;
  const row = data as { id: string; status: MyJoinRequest['status']; ledger_name: string; created_at: string } | null;
  return row ? { id: row.id, status: row.status, ledgerName: row.ledger_name, createdAt: row.created_at } : null;
}
export async function listJoinRequests(db: SupabaseClient, ledgerId: string): Promise<JoinRequest[]> {
  const { data, error } = await db.from('ledger_join_requests').select('*').eq('ledger_id', ledgerId).eq('status', 'pending').order('created_at');
  if (error) throw error;
  return (data ?? []).map(row => ({ id: row.id, ledgerId: row.ledger_id, userId: row.user_id, displayName: row.display_name, status: row.status, createdAt: row.created_at, decidedAt: row.decided_at, decidedBy: row.decided_by }));
}
/** 최근 내역 (지출내역과 메모로 카테고리를 추천할 때 쓴다) */
export async function listRecentEntries(db: SupabaseClient, ledgerId: string) {
  return db.from('transactions').select('title,memo,merchant,category_id').eq('ledger_id', ledgerId)
    .order('occurred_on', { ascending: false }).order('id', { ascending: false }).limit(1000);
}
export async function listMembers(db: SupabaseClient, ledgerId: string) { return db.from('ledger_members').select('*').eq('ledger_id', ledgerId); }
export async function setDisplayName(db: SupabaseClient, ledgerId: string, name: string) { return db.rpc('set_display_name', { target_ledger: ledgerId, name }); }
export async function setMonthStartDay(db: SupabaseClient, ledgerId: string, startDay: number) { return db.rpc('set_month_start_day', { target_ledger: ledgerId, start_day: startDay }); }
export async function listTransactions(db: SupabaseClient, ledgerId: string, month: string, startDay = 1) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new Error('Expected YYYY-MM');
  const { from, end } = periodRange(month, startDay);
  return listTransactionsBetween(db, ledgerId, from, end);
}
export async function addTransaction(db: SupabaseClient, input: { ledger_id: string; type: TransactionType; amount: number; occurred_on: string; occurred_time?: string | null; category_id?: string | null; payment_method_id?: string | null; merchant?: string | null; title?: string | null; memo?: string; source?: Transaction['source']; created_by: string }) { return db.from('transactions').insert(input).select().single(); }
export async function updateTransaction(db: SupabaseClient, id: string, changes: Partial<Pick<Parameters<typeof addTransaction>[1], 'type' | 'amount' | 'occurred_on' | 'occurred_time' | 'category_id' | 'payment_method_id' | 'merchant' | 'title' | 'memo'>>) { return db.from('transactions').update(changes).eq('id', id).select().single(); }
export async function listCategories(db: SupabaseClient, ledgerId: string) { return db.from('categories').select('*').eq('ledger_id', ledgerId).order('name'); }
export async function addCategory(db: SupabaseClient, category: Omit<Category, 'id'>) { return db.from('categories').insert(category).select().single(); }
export async function renameCategory(db: SupabaseClient, ledgerId: string, id: string, name: string) { return db.from('categories').update({ name: name.trim() }).eq('ledger_id', ledgerId).eq('id', id).select().single(); }
export async function deleteCategory(db: SupabaseClient, ledgerId: string, id: string) { return db.from('categories').delete().eq('ledger_id', ledgerId).eq('id', id).select().single(); }
export async function countCategoryUsage(db: SupabaseClient, ledgerId: string): Promise<Map<string, number>> {
  const { data, error } = await db.rpc('count_category_usage', { target_ledger: ledgerId });
  if (error) throw error;
  return new Map((data ?? []).map((row: { category_id: string; count: number | string }) => [row.category_id, Number(row.count)]));
}
export async function getBudget(db: SupabaseClient, ledgerId: string, month: string) { return db.from('monthly_budgets').select('*').eq('ledger_id', ledgerId).eq('month', month).maybeSingle(); }
export async function setBudget(db: SupabaseClient, ledgerId: string, month: string, amount: number) { return db.from('monthly_budgets').upsert({ ledger_id: ledgerId, month, amount }).select().single(); }
/** 전에 금액이나 종류를 못 읽은 알림은 지금 읽는 방법으로 채운다. 취소 알림은 DB에 저장된 금액으로만 처리하므로 그대로 둔다 */
export async function listImports(db: SupabaseClient, ledgerId: string) {
  const result = await db.from('imports').select('*,duplicate:transactions!imports_duplicate_ledger_fk(id,amount,occurred_on,title,memo,merchant,recurring_item_id)').eq('ledger_id', ledgerId).eq('status', 'pending').order('created_at', { ascending: false });
  const data = (result.data as ImportItem[] | null)?.map((item) => {
    if (isCancellation(item.raw_text)) return item;
    const { merchant, day, type, amount } = readPending(item);
    return { ...item, merchant, occurred_on: day, type, amount };
  });
  return { ...result, data: data ?? null };
}
/** 등록을 부탁하거나(true) 거두고 돌려준다(false). 알림을 받은 사람의 id 를 돌려준다 */
export async function shareImport(db: SupabaseClient, id: string, share: boolean) { return db.rpc('share_import', { item_id: id, share }); }
export async function resolveImport(db: SupabaseClient, id: string, action: 'accept' | 'ignore', values: { type?: TransactionType; amount?: number; date?: string; categoryId?: string; paymentMethodId?: string; merchant?: string; memo?: string } = {}) { return db.rpc('resolve_import', { item_id: id, action, item_type: values.type ?? null, item_amount: values.amount ?? null, item_date: values.date ?? null, item_category: values.categoryId ?? null, item_payment_method: values.paymentMethodId ?? null, item_merchant: values.merchant ?? null, item_memo: values.memo ?? '' }); }
/** 내 폰에 온 알림을 함께 보기로 한 결제수단 */
export async function listImportShares(db: SupabaseClient, userId: string): Promise<Set<string>> {
  const { data } = await db.from('import_shares').select('payment_method_id').eq('owner_id', userId);
  return new Set((data ?? []).map((row) => row.payment_method_id as string));
}
export type ImportBlockRow = { id: string; kind: 'sender' | 'shape'; app_name: string | null; label: string; created_at: string };
/** '앞으로도 무시'로 막은 내 알림. 최근 것이 위 */
export async function listImportBlocks(db: SupabaseClient, ledgerId: string) {
  const result = await db.from('import_blocks').select('id,kind,app_name,label,created_at').eq('ledger_id', ledgerId).order('created_at', { ascending: false });
  return { data: result.data as ImportBlockRow[] | null, error: result.error };
}
export type IgnoredImport = Pick<ImportItem, 'id' | 'merchant' | 'amount' | 'type' | 'occurred_on' | 'raw_text' | 'app_name'>;
/** 내가 최근에 무시한 알림 10개. 원문이 지워진 것은 되돌릴 수 없어 뺀다 */
export async function listIgnoredImports(db: SupabaseClient, ledgerId: string, userId: string) {
  const result = await db.from('imports').select('*').eq('ledger_id', ledgerId).eq('owner_id', userId).eq('status', 'ignored').not('raw_text', 'is', null).order('processed_at', { ascending: false }).limit(10);
  const data = (result.data as ImportItem[] | null)?.map((item): IgnoredImport => {
    if (isCancellation(item.raw_text)) return item;
    const { merchant, day, type, amount } = readPending(item);
    return { ...item, merchant, occurred_on: day, type, amount };
  });
  return { data: data ?? null, error: result.error };
}
export async function restoreImport(db: SupabaseClient, id: string) { return db.rpc('restore_import', { item_id: id }); }
export async function setImportSharing(db: SupabaseClient, methodId: string, share: boolean) { return db.rpc('set_import_sharing', { method_id: methodId, share }); }
export const createTransaction = addTransaction;
export const getMonthlyBudget = getBudget;
export const setMonthlyBudget = setBudget;
export const listPendingImports = listImports;
export async function acceptImport(db: SupabaseClient, id: string, values: Parameters<typeof resolveImport>[3] = {}) { return resolveImport(db, id, 'accept', values); }
export async function ignoreImport(db: SupabaseClient, id: string) { return resolveImport(db, id, 'ignore'); }
export async function listDeviceTokens(db: SupabaseClient, ledgerId: string) { return db.from('device_tokens').select('id,ledger_id,name,created_at,last_used_at,revoked_at').eq('ledger_id', ledgerId).order('created_at', { ascending: false }); }
export type PaymentMethodInput = Pick<PaymentMethod, 'ledger_id' | 'name' | 'kind'> & Partial<Pick<PaymentMethod, 'owner_id' | 'keywords' | 'billing_day' | 'billing_cutoff_day'>>;
export type RuleInput = Pick<Rule, 'ledger_id' | 'keyword'> & { created_by: string } & Partial<Pick<Rule, 'category_id' | 'set_type' | 'payment_method_id' | 'auto_accept'>>;
export type RecurringInput = Pick<RecurringItem, 'ledger_id' | 'name' | 'type' | 'amount' | 'day_of_month' | 'keyword'> & Partial<Pick<RecurringItem, 'category_id' | 'payment_method_id' | 'active' | 'frequency' | 'start_date' | 'end_date' | 'max_count' | 'total_count' | 'auto_create' | 'memo' | 'create_from' | 'ahead_months' | 'shift_holidays'>>;
/** 이 가게를 최근에 어떤 지출내역으로 적었는지. 살 때마다 다르면 null */
export async function learnedTitle(db: SupabaseClient, ledgerId: string, shop: string | null) {
  if (!shop) return null;
  const { data } = await db.rpc('learned_title', { target_ledger: ledgerId, shop });
  return (data as string | null) ?? null;
}
export async function listPaymentMethods(db: SupabaseClient, ledgerId: string) { return db.from('payment_methods').select('*').eq('ledger_id', ledgerId).is('archived_at', null).order('created_at'); }
export async function addPaymentMethod(db: SupabaseClient, input: PaymentMethodInput) { return db.from('payment_methods').insert(input).select().single(); }
export async function updatePaymentMethod(db: SupabaseClient, id: string, changes: Partial<Omit<PaymentMethodInput, 'ledger_id'>>) { return db.from('payment_methods').update(changes).eq('id', id).select().single(); }
export async function archivePaymentMethod(db: SupabaseClient, id: string) { return db.from('payment_methods').update({ archived_at: new Date().toISOString() }).eq('id', id); }
export async function listRules(db: SupabaseClient, ledgerId: string) { return db.from('rules').select('*').eq('ledger_id', ledgerId).order('created_at').order('id'); }
export async function addRule(db: SupabaseClient, input: RuleInput) { return db.from('rules').insert(input).select().single(); }
export async function updateRule(db: SupabaseClient, id: string, changes: Partial<Omit<RuleInput, 'ledger_id' | 'created_by'>>) { return db.from('rules').update(changes).eq('id', id).select().single(); }
export async function deleteRule(db: SupabaseClient, id: string) { return db.from('rules').delete().eq('id', id); }
export async function previewRule(db: SupabaseClient, ledgerId: string, keyword: string) { return db.rpc('preview_rule', { target_ledger: ledgerId, search_keyword: keyword }); }
export async function listRecurring(db: SupabaseClient, ledgerId: string) { return db.from('recurring_items').select('*').eq('ledger_id', ledgerId).order('day_of_month').order('created_at'); }
export async function addRecurring(db: SupabaseClient, input: RecurringInput) { return db.from('recurring_items').insert(input).select().single(); }
export async function updateRecurring(db: SupabaseClient, id: string, changes: Partial<Omit<RecurringInput, 'ledger_id'>>) { return db.from('recurring_items').update(changes).eq('id', id).select().single(); }
export async function deleteRecurring(db: SupabaseClient, id: string) { return db.from('recurring_items').delete().eq('id', id); }
export type InstallmentInput = { ledgerId: string; userId: string; total: number; months: number; firstDate: string; categoryId?: string | null; paymentMethodId?: string | null; merchant?: string | null; memo?: string };
export async function createInstallment(db: SupabaseClient, input: InstallmentInput) {
  const result = await db.rpc('create_installment', { target_ledger: input.ledgerId, target_user: input.userId, total: input.total, months: input.months, first_date: input.firstDate, category_id: input.categoryId ?? null, payment_method_id: input.paymentMethodId ?? null, merchant: input.merchant ?? null, memo: input.memo ?? '' });
  return { ...result, data: result.data as { id: string } | null };
}
export async function deleteInstallment(db: SupabaseClient, ledgerId: string, planId: string, fromDate: string) { return db.rpc('delete_installment', { target_ledger: ledgerId, plan_id: planId, from_date: fromDate }); }
export async function listInstallments(db: SupabaseClient, ledgerId: string, today: string): Promise<InstallmentStatus[]> {
  const { data, error } = await db.rpc('list_installments', { target_ledger: ledgerId, today });
  if (error) throw error;
  return (data ?? []).map((row: { plan: InstallmentPlan; paid_count: number | string; remaining_count: number | string; remaining_amount: number | string; next_date: string | null }) => ({ plan: row.plan, paidCount: Number(row.paid_count), remainingCount: Number(row.remaining_count), remainingAmount: Number(row.remaining_amount), nextDate: row.next_date }));
}
export type GeneratedRecurring = { transaction_id: string; ledger_id: string; item_name: string; amount: number; occurred_on: string };
export async function generateDueRecurring(db: SupabaseClient, ledgerId: string) {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone:'Asia/Seoul', year:'numeric', month:'2-digit', day:'2-digit' }).format(new Date());
  const result = await db.rpc('generate_due_recurring', { target_ledger: ledgerId, until_date: today });
  return { ...result, data: result.data as GeneratedRecurring[] | null };
}
/** 취소 알림의 원래 결제를 휴지통으로 옮기거나, 아직 등록하지 않은 원래 알림을 함께 무시한다 */
export async function cancelPayment(db: SupabaseClient, importId: string, target: { transactionId?: string | null; importId?: string | null }) { return db.rpc('cancel_payment', { item_id: importId, target_transaction: target.transactionId ?? null, target_import: target.importId ?? null }); }
/** 취소 알림과 금액이 같은 지출. 할부는 회차 금액이라 뺀다 */
export async function listCancelable(db: SupabaseClient, ledgerId: string, amounts: number[], from: string, to: string) {
  return db.from('transactions').select('id,amount,occurred_on,title,memo,merchant,payment_method_id').eq('ledger_id', ledgerId).eq('type', 'expense').is('installment_plan_id', null)
    .in('amount', amounts).gte('occurred_on', from).lte('occurred_on', to).order('occurred_on', { ascending: false }).order('created_at', { ascending: false }).limit(200);
}
/** 결제수단이 빈 지출. 오늘까지 최근 500건 (미리 등록한 내역은 반복 결제에서 고친다) */
export async function listEmptyPayment(db: SupabaseClient, ledgerId: string, today: string) {
  return db.from('transactions').select('id,amount,occurred_on,title,memo,merchant').eq('ledger_id', ledgerId).eq('type', 'expense').is('payment_method_id', null).lte('occurred_on', today)
    .order('occurred_on', { ascending: false }).order('id').limit(500).returns<Pick<Transaction, 'id' | 'amount' | 'occurred_on' | 'title' | 'memo' | 'merchant'>[]>();
}
/** 카드들의 기간 지출 (양 끝 포함) */
export async function listCardSpending(db: SupabaseClient, ledgerId: string, methodIds: string[], from: string, to: string) {
  type Row = Pick<Transaction, 'id' | 'type' | 'amount' | 'occurred_on' | 'payment_method_id'>;
  const all: Row[] = [];
  for (;;) {
    // 읽는 사이 내역이 늘거나 줄어도 겹치거나 빠지지 않게, 마지막으로 읽은 id 다음부터 읽는다
    const last = all.at(-1)?.id;
    const query = db.from('transactions').select('id,type,amount,occurred_on,payment_method_id').eq('ledger_id', ledgerId).eq('type', 'expense').in('payment_method_id', methodIds).gte('occurred_on', from).lte('occurred_on', to);
    const { data, error } = await (last ? query.gt('id', last) : query).order('id').limit(1000);
    if (error) return { data: null, error };
    all.push(...(data ?? []) as Row[]);
    if (!data || data.length < 1000) return { data: all, error: null };
  }
}
export async function mergeImport(db: SupabaseClient, importId: string, transactionId: string) { return db.rpc('merge_import', { item_id: importId, target_transaction: transactionId }); }
export async function listTransactionsRange(db: SupabaseClient, ledgerId: string, fromMonth: string, toMonth: string, startDay = 1) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(fromMonth) || !/^\d{4}-(0[1-9]|1[0-2])$/.test(toMonth) || fromMonth > toMonth) throw new Error('Expected ordered YYYY-MM range');
  return listTransactionsBetween(db, ledgerId, periodRange(fromMonth, startDay).from, periodRange(toMonth, startDay).end);
}
/** from ~ to (양 끝 포함) 의 내역 */
export async function listTransactionsDays(db: SupabaseClient, ledgerId: string, from: string, to: string) {
  const end = new Date(`${to}T00:00:00Z`);
  end.setUTCDate(end.getUTCDate() + 1);
  return listTransactionsBetween(db, ledgerId, from, end.toISOString().slice(0, 10));
}
/** 내역이 있는 마지막 날짜 (미리 등록된 반복·할부 포함). 내역이 없으면 null */
export async function lastTransactionDate(db: SupabaseClient, ledgerId: string): Promise<string | null> {
  const { data, error } = await db.from('transactions').select('occurred_on').eq('ledger_id', ledgerId).order('occurred_on', { ascending: false }).limit(1).maybeSingle<{ occurred_on: string }>();
  if (error) throw error;
  return data?.occurred_on ?? null;
}
async function listTransactionsBetween(db: SupabaseClient, ledgerId: string, from: string, end: string) {
  const all: Transaction[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await db.from('transactions').select('*').eq('ledger_id', ledgerId).gte('occurred_on', from).lt('occurred_on', end).order('occurred_on', { ascending: false }).order('id', { ascending: false }).range(offset, offset + 999);
    if (error) return { data: null, error };
    all.push(...(data ?? []) as Transaction[]);
    if (!data || data.length < 1000) return { data: all, error: null };
  }
}
export type AiTransactionQuery = { from: string; to: string; type?: TransactionType | null; categoryId?: string | null; keyword?: string | null };
export async function aiQueryTransactions(db: SupabaseClient, ledgerId: string, input: AiTransactionQuery) {
  return db.rpc('ai_query_transactions', { target_ledger: ledgerId, from_date: input.from, to_date: input.to, type_filter: input.type ?? null, category_filter: input.categoryId ?? null, keyword: input.keyword ?? null }).single();
}
export async function getRecurringStatus(db: SupabaseClient, ledgerId: string, month: string, startDay = 1) {
  const { from, to } = periodRange(month, startDay);
  // 지난달 말 결제일이 쉬는 날이라 이번 달로 밀린 것도 찾는다
  const since = new Date(Date.parse(`${from}T00:00:00Z`) - 14 * 86_400_000).toISOString().slice(0, 10);
  const [items, transactions, skipped] = await Promise.all([
    listRecurring(db, ledgerId), listTransactions(db, ledgerId, month, startDay),
    db.from('skipped_recurring_dates').select('recurring_item_id,occurred_on,moved_transaction').gte('occurred_on', since).lte('occurred_on', to).returns<SkippedDate[]>(),
  ]);
  if (skipped.error) throw skipped.error;
  if (items.error) throw items.error;
  if (transactions.error) throw transactions.error;
  return recurringStatus(items.data ?? [], transactions.data ?? [], month, startDay, skipped.data ?? []);
}
/** 반복 결제가 아니라고 한 이름 */
export async function listDismissedSuggestions(db: SupabaseClient, ledgerId: string) { return db.from('dismissed_suggestions').select('keyword').eq('ledger_id', ledgerId).order('created_at', { ascending: false }); }
export async function dismissSuggestion(db: SupabaseClient, ledgerId: string, keyword: string) { return db.from('dismissed_suggestions').upsert({ ledger_id: ledgerId, keyword }, { onConflict: 'ledger_id,keyword', ignoreDuplicates: true }); }
export async function undismissSuggestion(db: SupabaseClient, ledgerId: string, keyword: string) { return db.from('dismissed_suggestions').delete().eq('ledger_id', ledgerId).eq('keyword', keyword); }
export async function suggestRecurring(db: SupabaseClient, ledgerId: string) {
  const currentMonth = monthKey();
  const months = [-2, -1, 0].map(offset => shiftMonth(currentMonth, offset));
  const [items, transactions, dismissed] = await Promise.all([listRecurring(db, ledgerId), listTransactionsRange(db, ledgerId, months[0], months[2]), listDismissedSuggestions(db, ledgerId)]);
  if (items.error) throw items.error;
  if (transactions.error) throw transactions.error;
  if (dismissed.error) throw dismissed.error;
  const hidden = new Set(dismissed.data.map(row => row.keyword));
  return recurringSuggestions(transactions.data ?? [], items.data ?? [], months).filter(s => !hidden.has(s.keyword));
}
/** Use a server-only service client and user ID from auth.getUser(). */
export async function reserveAiBudget(db: SupabaseClient, ledgerId: string, userId: string, reserveKrw: number, capKrw: number) {
  return db.rpc('reserve_ai_budget', { target_ledger: ledgerId, target_user: userId, reserve_krw: reserveKrw, cap_krw: capKrw });
}
/** Use a server-only service client and user ID from auth.getUser(). */
export async function settleAiUsage(db: SupabaseClient, id: string, userId: string, inputTokens: number, outputTokens: number, costKrw: number) {
  return db.rpc('settle_ai_usage', { usage_id: id, target_user: userId, input_tokens: inputTokens, output_tokens: outputTokens, cost_krw: costKrw });
}
export async function getAiUsageSummary(db: SupabaseClient, ledgerId: string, month: string) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new Error('Expected YYYY-MM');
  const { data, error } = await db.rpc('ai_usage_summary', { target_ledger: ledgerId, target_month: `${month}-01` }).single();
  if (error) throw error;
  const row = data as { spent_krw: number; reserved_krw: number } | null;
  return { spentKrw: Number(row?.spent_krw ?? 0), reservedKrw: Number(row?.reserved_krw ?? 0) };
}

/** 조건에 맞는 최근 내역 300건까지 */
export async function findTransactions(db: SupabaseClient, ledgerId: string, f: SearchFilter) {
  const { data, error } = await db.rpc('find_transactions', {
    target_ledger: ledgerId, query: f.q || null, from_date: f.from || null, to_date: f.to || null, kind: f.type || null,
    category_key: f.category || null, payment_key: f.payment || null, min_amount: f.min ? Number(f.min) : null, max_amount: f.max ? Number(f.max) : null,
    repeating: f.repeat ? f.repeat === 'only' : null, author: f.author || null, max_rows: 300,
  });
  return { data: data as Transaction[] | null, error };
}
/** 내가 받은 앱 알림 (최근 30일) */
export async function listNotices(db: SupabaseClient, ledgerId: string, userId: string) {
  const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const { data, error } = await db.from('notices').select('id,title,body,url,created_at').eq('ledger_id', ledgerId).eq('user_id', userId).gte('created_at', since).order('created_at', { ascending: false }).limit(100);
  if (error) throw error;
  return data as { id: string; title: string; body: string; url: string; created_at: string }[];
}
