"use server";

import { revalidatePath } from "next/cache";
import { redirect, RedirectType } from "next/navigation";
import { after } from "next/server";
import { notifyLedger, notifyUsers } from "@/lib/push/notify";
import { dayUrl, formatSigned, nowTime, todayIso } from "@/components/format";
import { importTime, readPending } from "@/lib/import/parse";
import { blockValue, importShape, isBlocked } from "@/lib/import/block";
import { getAppContext } from "@/app/_lib/context";
import {
  acceptImport,
  approveJoin,
  addCategory,
  addPaymentMethod,
  addRecurring,
  addRule,
  addTransaction,
  archivePaymentMethod,
  createInstallment,
  createInvite,
  deleteCategory,
  deleteInstallment,
  deleteRecurring,
  dismissSuggestion,
  undismissSuggestion,
  deleteRule,
  generateDueRecurring,
  ignoreImport,
  restoreImport,
  listCategories,
  listPaymentMethods,
  listRules,
  merchantCategoryHistory,
  cancelPayment,
  mergeImport,
  rejectJoin,
  renameCategory,
  setDisplayName,
  setImportSharing,
  setMonthlyBudget,
  shareImport,
  updatePaymentMethod,
  updateRecurring,
  updateRule,
  updateTransaction,
} from "@/lib/db/queries";
import { trashTransaction } from "@/lib/db/trash";
import type { PaymentMethod, TransactionType } from "@/lib/db/types";
import { parseVoice } from "@/lib/voice/parse";
import { resolveVoiceEntry } from "@/lib/voice/category";
import type { FormState } from "@/components/transaction-form";

const TYPES: TransactionType[] = ["income", "expense", "transfer"];
const KINDS: PaymentMethod["kind"][] = ["card", "account", "cash"];
const MAX_AMOUNT = 9_999_999_999;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/* ───────── 입력 검증 도우미 ───────── */

function str(formData: FormData, key: string, max = 200) {
  return String(formData.get(key) ?? "").trim().slice(0, max);
}

function optionalId(formData: FormData, key: string): string | null {
  const v = String(formData.get(key) ?? "");
  return UUID.test(v) ? v : null;
}

function requiredId(formData: FormData, key: string): string {
  const v = String(formData.get(key) ?? "");
  if (!UUID.test(v)) throw new Error(`잘못된 ${key}`);
  return v;
}

function isRealDate(value: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d;
}

function parseAmount(raw: string): number | null {
  const clean = raw.replace(/[,\s원]/g, "");
  if (!/^\d{1,10}$/.test(clean)) return null;
  const n = Number(clean);
  return Number.isSafeInteger(n) && n <= MAX_AMOUNT ? n : null;
}

function readTransaction(formData: FormData) {
  const type = String(formData.get("type")) as TransactionType;
  const amount = Number(formData.get("amount"));
  const occurredOn = String(formData.get("occurredOn") ?? "");
  const categoryId = optionalId(formData, "categoryId");
  const paymentMethodId = optionalId(formData, "paymentMethodId");
  const memo = str(formData, "memo");
  // null 이면 DB가 메모에서 나눈다 (AI로 추가한 내역). " · "는 예전 메모의 구분 기호라 이름에는 쓰지 않는다
  const title = formData.has("title") ? str(formData, "title").replaceAll(" · ", " ") : null;
  const occurredTime = str(formData, "occurredTime", 8).slice(0, 5) || null;

  if (!TYPES.includes(type)) return { error: "거래 종류를 골라주세요" } as const;
  if (!Number.isSafeInteger(amount) || amount <= 0 || amount > MAX_AMOUNT) return { error: "금액을 입력해주세요" } as const;
  if (!isRealDate(occurredOn)) return { error: "날짜를 확인해주세요" } as const;
  if (occurredTime && !/^([01]\d|2[0-3]):[0-5]\d$/.test(occurredTime)) return { error: "시간을 확인해주세요" } as const;
  return {
    value: { type, amount, occurredOn, occurredTime, categoryId: type === "transfer" ? null : categoryId, paymentMethodId, title, memo },
  } as const;
}

type AppContext = Awaited<ReturnType<typeof getAppContext>>;

/** 거래가 새로 생겼을 때 배우자에게 푸시. 응답을 늦추지 않도록 after()로 보낸다 */
function notifyAdded(ctx: AppContext, t: { type: TransactionType; amount: number; occurredOn: string; title?: string | null; memo: string }) {
  const me = ctx.members.find((m) => m.userId === ctx.user.id)?.name ?? "배우자";
  after(() =>
    notifyLedger(ctx.ledger.id, ctx.user.id, {
      title: `${me}님이 내역을 입력했어요`,
      body: `${formatSigned(t.amount, t.type)}${t.title || t.memo ? ` · ${t.title || t.memo}` : ""}`,
      url: dayUrl(t.occurredOn),
    }).catch(() => {}),
  );
}

type TxValue = { type: TransactionType; amount: number; occurredOn: string; categoryId: string | null; paymentMethodId: string | null; title: string | null; memo: string };

/** 이름과 메모를 한 칸만 받는 DB 함수에 넘길 때. DB가 다시 두 칸으로 나눈다 */
const joinEntry = (v: Pick<TxValue, "title" | "memo">) => [v.title, v.memo].filter(Boolean).join(" · ");

async function createInstallmentPlan(ctx: AppContext, v: TxValue, formData: FormData): Promise<FormState> {
  const months = Number(formData.get("months"));
  if (v.type !== "expense") return { error: "할부는 지출에만 쓸 수 있어요" };
  if (!Number.isInteger(months) || months < 2 || months > 36) return { error: "할부 개월은 2~36개월로 골라주세요" };
  if (v.amount < months) return { error: "금액이 할부 개월 수보다 커야 해요" };
  const { error } = await createInstallment(ctx.db, {
    ledgerId: ctx.ledger.id,
    userId: ctx.user.id,
    total: v.amount,
    months,
    firstDate: v.occurredOn,
    categoryId: v.categoryId,
    paymentMethodId: v.paymentMethodId,
    memo: joinEntry(v),
  });
  if (error) return { error: "저장하지 못했어요. 다시 시도해주세요" };
  notifyAdded(ctx, { ...v, title: `${v.title || v.memo ? `${v.title || v.memo} · ` : ""}${months}개월 할부` });
  refreshAll();
  redirect("/recurring?saved=installment");
}

async function createRepeat(ctx: AppContext, v: TxValue, formData: FormData): Promise<FormState> {
  const frequency = String(formData.get("frequency"));
  if (frequency !== "weekly" && frequency !== "monthly" && frequency !== "yearly") return { error: "반복 주기를 골라주세요" };
  const endMode = String(formData.get("endMode") ?? "none");
  const endDate = endMode === "date" ? String(formData.get("endDate") ?? "") : null;
  const maxCount = endMode === "count" ? Number(formData.get("maxCount")) : null;
  if (endDate !== null && (!isRealDate(endDate) || endDate < v.occurredOn)) return { error: "끝나는 날은 시작일 뒤로 정해주세요" };
  if (maxCount !== null && (!Number.isInteger(maxCount) || maxCount < 1 || maxCount > 600)) return { error: "횟수는 1~600 사이로 정해주세요" };
  const category = v.categoryId ? (await listCategories(ctx.db, ctx.ledger.id)).data?.find((c) => c.id === v.categoryId)?.name : null;
  const name = (v.title || v.memo || category || (v.type === "income" ? "반복 수입" : "반복 지출")).slice(0, 40);
  const { data: item, error } = await addRecurring(ctx.db, {
    ledger_id: ctx.ledger.id,
    name,
    memo: v.title || v.memo.length > 40 ? v.memo : "",
    keyword: name,
    type: v.type,
    amount: v.amount,
    day_of_month: Number(v.occurredOn.slice(8)),
    category_id: v.categoryId,
    payment_method_id: v.paymentMethodId,
    active: true,
    frequency,
    start_date: v.occurredOn,
    end_date: endDate,
    max_count: maxCount,
    auto_create: true,
  });
  if (error) return { error: "저장하지 못했어요. 다시 시도해주세요" };
  // 시작일이 오늘 이전이면 지난 회차를, 그 뒤로는 3개월 치를 바로 만든다
  await generateDueRecurring(ctx.db, ctx.ledger.id);
  const { data: posted } = await ctx.db.from("transactions").select("id").eq("recurring_item_id", item.id).lte("occurred_on", todayIso()).limit(1);
  // 시작일이 나중이면 그날 자동 등록 알림이 간다
  if (posted?.length) notifyAdded(ctx, v);
  refreshAll();
  redirect("/recurring?saved=repeat");
}

function refreshAll() {
  revalidatePath("/", "layout");
}

/* ───────── 거래 ───────── */

export async function createTransactionAction(_: FormState, formData: FormData): Promise<FormState> {
  const parsed = readTransaction(formData);
  if ("error" in parsed) return { error: parsed.error };
  const ctx = await getAppContext();
  const v = parsed.value;
  const plan = String(formData.get("plan") ?? "once");
  if (plan === "installment") return createInstallmentPlan(ctx, v, formData);
  if (plan === "repeat") return createRepeat(ctx, v, formData);
  const { error } = await addTransaction(ctx.db, {
    ledger_id: ctx.ledger.id,
    type: v.type,
    amount: v.amount,
    occurred_on: v.occurredOn,
    occurred_time: v.occurredTime,
    category_id: v.categoryId,
    payment_method_id: v.paymentMethodId,
    title: v.title,
    memo: v.memo,
    created_by: ctx.user.id,
  });
  if (error) return { error: "저장하지 못했어요. 다시 시도해주세요" };
  notifyAdded(ctx, v);
  refreshAll();
  const back = str(formData, "back", 20);
  if (back === "/recurring") redirect("/recurring");
  // 저장한 뒤 뒤로 가면 입력 화면이 아니라 달력이 나오도록 입력 화면 자리를 바꿔 넣는다
  redirect(dayUrl(v.occurredOn), RedirectType.replace);
}

export async function updateTransactionAction(_: FormState, formData: FormData): Promise<FormState> {
  const id = optionalId(formData, "id");
  const parsed = readTransaction(formData);
  if ("error" in parsed) return { error: parsed.error };
  if (!id) return { error: "잘못된 요청이에요" };
  const ctx = await getAppContext();
  const { db } = ctx;
  const v = parsed.value;
  const { data: before } = await db
    .from("transactions")
    .select("category_id,merchant")
    .eq("id", id)
    .maybeSingle<{ category_id: string | null; merchant: string | null }>();
  const { error } = await updateTransaction(db, id, {
    type: v.type,
    amount: v.amount,
    occurred_on: v.occurredOn,
    occurred_time: v.occurredTime,
    category_id: v.categoryId,
    payment_method_id: v.paymentMethodId,
    title: v.title ?? undefined,
    memo: v.memo,
  });
  if (error) return { error: "수정하지 못했어요. 다시 시도해주세요" };
  refreshAll();
  const suggest = before ? await ruleSuggestQuery(ctx, ruleKeyword(before.merchant, v.memo, v.title), v.categoryId, before.category_id) : "";
  redirect(`${dayUrl(v.occurredOn)}${suggest ? `&${suggest}` : ""}`, RedirectType.replace);
}

export async function deleteTransactionAction(formData: FormData) {
  const id = requiredId(formData, "id");
  const day = str(formData, "day", 10);
  const { db } = await getAppContext();
  const { error } = await trashTransaction(db, id);
  if (error) redirect(`/transactions/${id}?error=delete`);
  refreshAll();
  redirect(/^\d{4}-\d{2}-\d{2}$/.test(day) ? dayUrl(day) : "/transactions", RedirectType.replace);
}

/** 목록에서 밀어서 삭제 (화면 이동 없음) */
export async function trashRowAction(id: string): Promise<{ ok: boolean }> {
  if (!UUID.test(id)) return { ok: false };
  const { db } = await getAppContext();
  if ((await trashTransaction(db, id)).error) return { ok: false };
  refreshAll();
  return { ok: true };
}

/**
 * AI가 방금 추가한 거래 되돌리기 (화면 이동 없음).
 * 본인이 AI로 추가했고 24시간 안인 거래만 지운다. 배우자 거래나 직접 입력한 거래는 지울 수 없다.
 */
export async function undoTransactionAction(id: string): Promise<{ ok: boolean }> {
  if (!UUID.test(id)) return { ok: false };
  const { db, user, ledger } = await getAppContext();
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { data, error } = await db
    .from("transactions")
    .select("id")
    .eq("id", id)
    .eq("ledger_id", ledger.id)
    .eq("created_by", user.id)
    .eq("source", "ai")
    .gte("created_at", since)
    .maybeSingle();
  if (error || !data) return { ok: false };
  // 직접 삭제 권한이 없어 휴지통을 거친다
  const ok = !(await trashTransaction(db, id)).error;
  if (ok) refreshAll();
  return { ok };
}

/** AI가 만든 확인 카드(draft)를 사용자가 눌러 저장 */
export async function confirmAiDraftAction(draft: {
  type: string;
  amount: number;
  occurredOn: string;
  categoryId: string | null;
  paymentMethodId: string | null;
  memo: string;
}): Promise<{ id?: string; error?: string }> {
  const fd = new FormData();
  fd.set("type", draft.type);
  fd.set("amount", String(draft.amount));
  fd.set("occurredOn", draft.occurredOn);
  fd.set("categoryId", draft.categoryId ?? "");
  fd.set("paymentMethodId", draft.paymentMethodId ?? "");
  fd.set("memo", String(draft.memo ?? ""));
  const parsed = readTransaction(fd);
  if ("error" in parsed) return { error: parsed.error };
  const ctx = await getAppContext();
  const v = parsed.value;
  const { data, error } = await addTransaction(ctx.db, {
    ledger_id: ctx.ledger.id,
    type: v.type,
    amount: v.amount,
    occurred_on: v.occurredOn,
    category_id: v.categoryId,
    payment_method_id: v.paymentMethodId,
    memo: v.memo,
    created_by: ctx.user.id,
    source: "ai",
  });
  if (error || !data) return { error: "저장하지 못했어요" };
  notifyAdded(ctx, v);
  refreshAll();
  return { id: (data as { id: string }).id };
}

/* ───────── 확인 대기함 ───────── */

/** 등록 함수가 시간을 받지 않고 이름과 메모도 한 칸으로 받아, 만들어진 내역에 따로 넣는다. 실패해도 내역은 이미 등록된 뒤라 멈추지 않는다 */
async function saveImportDetails(ctx: AppContext, transactionId: unknown, details: { occurred_time: string | null; title?: string; memo?: string }) {
  if (typeof transactionId !== "string") return;
  const { error } = await updateTransaction(ctx.db, transactionId, details);
  if (error) console.error("import details not saved", error.message);
}

/** 확인 대기 내역을 (수정한 값으로) 등록 */
export async function acceptImportAction(_: FormState, formData: FormData): Promise<FormState> {
  const importId = optionalId(formData, "importId");
  const parsed = readTransaction(formData);
  if ("error" in parsed) return { error: parsed.error };
  if (!importId) return { error: "잘못된 요청이에요" };
  const ctx = await getAppContext();
  const v = parsed.value;
  const { data: before } = await ctx.db
    .from("imports")
    .select("category_id,merchant")
    .eq("id", importId)
    .maybeSingle<{ category_id: string | null; merchant: string | null }>();
  const { data: created, error } = await acceptImport(ctx.db, importId, {
    type: v.type,
    amount: v.amount,
    date: v.occurredOn,
    categoryId: v.categoryId ?? undefined,
    paymentMethodId: v.paymentMethodId ?? undefined,
    merchant: str(formData, "merchant") || undefined,
    memo: joinEntry(v),
  });
  if (error) return { error: "등록하지 못했어요. 이미 처리된 내역일 수 있어요" };
  await saveImportDetails(ctx, created, { occurred_time: v.occurredTime, title: v.title ?? undefined, memo: v.memo });
  notifyAdded(ctx, v);
  refreshAll();
  const suggest = await ruleSuggestQuery(ctx, ruleKeyword(str(formData, "merchant") || before?.merchant, v.memo, v.title), v.categoryId, before?.category_id ?? null);
  redirect(suggest ? `/inbox?${suggest}` : "/inbox");
}

/** 수정 없이 바로 등록 */
export async function quickAcceptImportAction(formData: FormData) {
  const importId = requiredId(formData, "importId");
  const ctx = await getAppContext();
  const { data: item } = await ctx.db
    .from("imports")
    .select("type,amount,occurred_on,merchant,raw_text,received_at,source")
    .eq("id", importId)
    .eq("status", "pending")
    .maybeSingle<{ type: TransactionType | null; amount: number | null; occurred_on: string | null; merchant: string | null; raw_text: string; received_at: string; source: string }>();
  if (!item) redirect("/inbox?error=accept");
  const { merchant, day, type, amount } = readPending(item);
  if (!type || amount == null || !day) redirect("/inbox?error=accept");
  const { data: created, error } = await acceptImport(ctx.db, importId, { type, amount: Number(amount), date: day, merchant: merchant ?? undefined });
  if (error) redirect("/inbox?error=accept");
  const time = importTime(item.raw_text, item.received_at, day);
  if (time) await saveImportDetails(ctx, created, { occurred_time: time });
  notifyAdded(ctx, { type, amount: Number(amount), occurredOn: day, memo: merchant ?? "" });
  refreshAll();
  redirect("/inbox");
}

export async function ignoreImportAction(formData: FormData) {
  const importId = requiredId(formData, "importId");
  const { db } = await getAppContext();
  const { error } = await ignoreImport(db, importId);
  if (error) redirect("/inbox?error=ignore");
  refreshAll();
  redirect("/inbox");
}

/** 실수로 무시한 알림을 확인 대기로 되돌린다. '앞으로도 무시'는 그대로 두고 알려만 준다 */
export async function restoreImportAction(formData: FormData) {
  const importId = requiredId(formData, "importId");
  const { db, ledger, user } = await getAppContext();
  const { error } = await restoreImport(db, importId);
  if (error) redirect("/inbox?error=restore");
  const [{ data: item }, { data: blocks }] = await Promise.all([
    db.from("imports").select("raw_text,app_name").eq("id", importId).maybeSingle(),
    db.from("import_blocks").select("kind,app_name,value").eq("ledger_id", ledger.id).eq("owner_id", user.id),
  ]);
  refreshAll();
  redirect(`/inbox?done=${item?.raw_text && isBlocked(blocks ?? [], item.app_name, item.raw_text) ? "restoredBlocked" : "restored"}`);
}

/** 이 알림을 무시하고, 앞으로 같은 곳(sender)이나 같은 문장(shape)의 알림도 받지 않는다. 대기 중인 같은 알림도 함께 무시한다 */
export async function blockImportAction(formData: FormData) {
  const importId = requiredId(formData, "importId");
  const kind: "sender" | "shape" = formData.get("kind") === "sender" ? "sender" : "shape";
  const { db, ledger, user } = await getAppContext();
  const { data: item } = await db.from("imports").select("raw_text,app_name").eq("id", importId).eq("owner_id", user.id).eq("status", "pending").maybeSingle();
  const value = item?.raw_text ? blockValue(kind, item.raw_text) : null;
  if (!item?.raw_text || !value) redirect("/inbox?error=block");
  const label = (kind === "sender" ? value : importShape(item.raw_text).replace(/#/g, "0")).slice(0, 200);
  const { error } = await db.from("import_blocks").upsert({ ledger_id: ledger.id, kind, app_name: item.app_name ?? null, value, label }, { onConflict: "ledger_id,owner_id,kind,app_name,value", ignoreDuplicates: true });
  if (error) redirect("/inbox?error=block");
  const { data: pending } = await db.from("imports").select("id,raw_text,app_name").eq("ledger_id", ledger.id).eq("owner_id", user.id).eq("status", "pending");
  const rule = [{ kind, app_name: item.app_name ?? null, value }];
  for (const p of pending ?? []) if (p.id === importId || (p.raw_text && isBlocked(rule, p.app_name, p.raw_text))) await ignoreImport(db, p.id);
  refreshAll();
  redirect("/inbox?done=blocked");
}

/** '앞으로도 무시'를 푼다 */
export async function unblockImportAction(formData: FormData) {
  const blockId = requiredId(formData, "blockId");
  const { db } = await getAppContext();
  await db.from("import_blocks").delete().eq("id", blockId);
  refreshAll();
  redirect("/settings/import");
}

/** 내 폰에 온 결제 알림 한 건을 함께 쓰는 사람에게 부탁한다. 부탁한 건만 상대에게 보인다 */
export async function shareImportAction(formData: FormData) {
  const importId = requiredId(formData, "importId");
  const ctx = await getAppContext();
  const { data: item } = await ctx.db
    .from("imports")
    .select("type,amount,occurred_on,merchant,raw_text,received_at,source")
    .eq("id", importId)
    .eq("owner_id", ctx.user.id)
    .eq("status", "pending")
    .maybeSingle<Parameters<typeof readPending>[0]>();
  if (!item) redirect("/inbox?error=share");
  const { error } = await shareImport(ctx.db, importId, true);
  if (error) redirect("/inbox?error=share");
  const { merchant, type, amount } = readPending(item);
  const me = ctx.members.find((m) => m.userId === ctx.user.id)?.name ?? "배우자";
  const body = [amount != null && type && formatSigned(Number(amount), type), merchant].filter(Boolean).join(" · ");
  after(() => notifyLedger(ctx.ledger.id, ctx.user.id, { title: `${me}님이 등록을 부탁했어요`, body: body || "확인 대기에서 내역을 확인해 주세요.", url: "/inbox" }).catch(() => {}));
  refreshAll();
  redirect("/inbox?done=shared");
}

/** 내가 한 부탁을 거두거나, 부탁받은 사람이 돌려준다. 돌려줄 때만 상대에게 알린다 */
export async function returnImportAction(formData: FormData) {
  const importId = requiredId(formData, "importId");
  const ctx = await getAppContext();
  const { data: ownerId, error } = await shareImport(ctx.db, importId, false);
  if (error || typeof ownerId !== "string") redirect("/inbox?error=share");
  refreshAll();
  if (ownerId === ctx.user.id) redirect("/inbox?done=unshared");
  const me = ctx.members.find((m) => m.userId === ctx.user.id)?.name ?? "배우자";
  after(() => notifyUsers(ctx.ledger.id, [ownerId], { title: `${me}님이 내역을 돌려줬어요`, body: "확인 대기에서 직접 등록하거나 무시해 주세요.", url: "/inbox" }).catch(() => {}));
  redirect("/inbox?done=returned");
}

/** 취소 알림: 원래 지출은 휴지통으로, 아직 등록 전이면 두 알림을 함께 무시한다 */
export async function cancelPaymentAction(formData: FormData) {
  const importId = requiredId(formData, "importId");
  const transactionId = optionalId(formData, "transactionId");
  const originalId = optionalId(formData, "originalId");
  const { db } = await getAppContext();
  const { error } = await cancelPayment(db, importId, { transactionId, importId: originalId });
  if (error) redirect("/inbox?error=cancel");
  refreshAll();
  redirect(transactionId ? "/inbox?done=cancel" : "/inbox?done=cancelPending");
}

/** 이미 입력한 거래와 같은 내역: 새로 만들지 않고 합친다 (배우자 알림 없음) */
export async function mergeImportAction(formData: FormData) {
  const importId = requiredId(formData, "importId");
  const transactionId = requiredId(formData, "transactionId");
  const { db } = await getAppContext();
  const { error } = await mergeImport(db, importId, transactionId);
  if (error) redirect("/inbox?error=merge");
  refreshAll();
  redirect("/inbox?done=merge");
}

/* ───────── 예산·가계부 ───────── */

export async function setBudgetAction(_: FormState, formData: FormData): Promise<FormState> {
  const amount = parseAmount(String(formData.get("amount") ?? ""));
  const month = str(formData, "month", 7);
  if (amount == null) return { error: "예산 금액을 숫자로 입력해주세요" };
  if (!isRealDate(`${month}-01`)) return { error: "월을 확인해주세요" };
  const { db, ledger } = await getAppContext();
  const { error } = await setMonthlyBudget(db, ledger.id, `${month}-01`, amount);
  if (error) return { error: "예산을 저장하지 못했어요" };
  refreshAll();
  return {};
}

export async function createInviteAction(): Promise<{ code?: string; error?: string }> {
  const { db, ledger } = await getAppContext();
  const { data, error } = await createInvite(db, ledger.id);
  if (error || typeof data !== "string") return { error: "초대 링크를 만들지 못했어요" };
  return { code: data };
}

export async function setDisplayNameAction(_: FormState, formData: FormData): Promise<FormState> {
  const name = str(formData, "name", 30);
  if (!name) return { error: "이름을 입력해주세요" };
  const { db, ledger } = await getAppContext();
  const { error } = await setDisplayName(db, ledger.id, name);
  if (error) return { error: "이름을 저장하지 못했어요" };
  refreshAll();
  return {};
}

/* ───────── 결제수단 ───────── */

function keywordsFrom(formData: FormData): string[] {
  return [
    ...new Set(
      str(formData, "keywords", 300)
        .split(/[,\n]/)
        .map((k) => k.trim())
        .filter((k) => k.length > 0 && k.length <= 30),
    ),
  ].slice(0, 10);
}

export async function savePaymentMethodAction(_: FormState, formData: FormData): Promise<FormState> {
  const id = optionalId(formData, "id");
  const name = str(formData, "name", 40);
  const kind = String(formData.get("kind")) as PaymentMethod["kind"];
  const mine = formData.get("mine") === "on";
  if (!name) return { error: "이름을 입력해주세요" };
  if (!KINDS.includes(kind)) return { error: "종류를 골라주세요" };
  const day = (key: string) => {
    const value = Number(formData.get(key) || 0);
    return Number.isInteger(value) && value >= 1 && value <= 31 ? value : null;
  };
  const billingDay = kind === "card" ? day("billingDay") : null;
  const cutoffDay = billingDay ? day("cutoffDay") : null;
  if (billingDay && !cutoffDay) return { error: "이용 기간 마지막 날을 골라주세요" };
  const ctx = await getAppContext();
  const values = { name, kind, keywords: keywordsFrom(formData), owner_id: mine ? ctx.user.id : null, billing_day: billingDay, billing_cutoff_day: cutoffDay };
  const { error } = id
    ? await updatePaymentMethod(ctx.db, id, values)
    : await addPaymentMethod(ctx.db, { ledger_id: ctx.ledger.id, ...values });
  if (error) return { error: "저장하지 못했어요" };
  refreshAll();
  // 추가는 같은 화면에 머문다 (같은 주소로 redirect 하면 저장 중 상태가 멈추는 경우가 있다). 수정은 ?edit= 에서 목록으로
  if (id) return { go: "/settings/payment-methods" };
  return undefined;
}

/** 내 폰에 온 이 카드의 결제 알림을 함께 쓰는 사람과 같이 볼지 켜고 끈다 */
export async function toggleImportSharingAction(formData: FormData) {
  const id = requiredId(formData, "id");
  const { db } = await getAppContext();
  const { error } = await setImportSharing(db, id, formData.get("share") === "on");
  if (error) redirect("/settings/payment-methods?error=share");
  refreshAll();
}

export async function archivePaymentMethodAction(formData: FormData) {
  const id = requiredId(formData, "id");
  const { db } = await getAppContext();
  const { error } = await archivePaymentMethod(db, id);
  if (error) redirect("/settings/payment-methods?error=archive");
  refreshAll();
  redirect("/settings/payment-methods");
}

export async function deleteInstallmentAction(formData: FormData) {
  const id = requiredId(formData, "id");
  const { db, ledger } = await getAppContext();
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const { error } = await deleteInstallment(db, ledger.id, id, today);
  if (error) redirect("/recurring?error=installment");
  refreshAll();
  redirect("/recurring");
}

/* ───────── 참여 요청 ───────── */

export async function approveJoinAction(formData: FormData) {
  const id = requiredId(formData, "id");
  const { db } = await getAppContext();
  // 같은 화면으로 redirect 하면 가끔 멈춰서, 다시 그리기만 한다
  const { error } = await approveJoin(db, id);
  if (error) throw new Error("참여 요청을 승인하지 못했어요");
  refreshAll();
}

export async function rejectJoinAction(formData: FormData) {
  const id = requiredId(formData, "id");
  const { db } = await getAppContext();
  await rejectJoin(db, id);
  refreshAll();
}

/* ───────── 카테고리 ───────── */

export async function saveCategoryAction(_: FormState, formData: FormData): Promise<FormState> {
  const id = optionalId(formData, "id");
  const name = str(formData, "name", 30);
  if (!name) return { error: "이름을 입력해주세요" };
  const ctx = await getAppContext();
  let type = String(formData.get("type"));
  if (id) {
    const { data, error } = await renameCategory(ctx.db, ctx.ledger.id, id, name);
    if (error) return { error: error.code === "23505" ? "같은 이름의 카테고리가 이미 있어요" : "저장하지 못했어요" };
    type = (data as { type?: string } | null)?.type ?? type;
  } else {
    if (type !== "income" && type !== "expense") return { error: "종류를 골라주세요" };
    const { error } = await addCategory(ctx.db, { ledger_id: ctx.ledger.id, name, type });
    if (error) return { error: error.code === "23505" ? "같은 이름의 카테고리가 이미 있어요" : "저장하지 못했어요" };
  }
  refreshAll();
  // 추가는 같은 화면에 머문다. 수정은 ?edit= 에서 목록으로
  if (id) return { go: `/settings/categories?type=${type === "income" ? "income" : "expense"}` };
  return undefined;
}

export async function deleteCategoryAction(formData: FormData) {
  const id = requiredId(formData, "id");
  const type = formData.get("type") === "income" ? "income" : "expense";
  const { db, ledger } = await getAppContext();
  // 이 카테고리로 자동 등록하던 규칙은 카테고리가 비면 엉뚱하게 자동 저장될 수 있어 자동 등록을 끈다
  const { error: offError } = await db.from("rules").update({ auto_accept: false }).eq("ledger_id", ledger.id).eq("category_id", id).eq("auto_accept", true);
  if (offError) redirect(`/settings/categories?type=${type}&error=delete`);
  const { error } = await deleteCategory(db, ledger.id, id);
  if (error) redirect(`/settings/categories?type=${type}&error=delete`);
  refreshAll();
  redirect(`/settings/categories?type=${type}`);
}

/* ───────── 자동 분류 규칙 ───────── */

export async function saveRuleAction(_: FormState, formData: FormData): Promise<FormState> {
  const id = optionalId(formData, "id");
  const keyword = str(formData, "keyword", 40);
  const rawType = String(formData.get("setType") ?? "");
  const setType = TYPES.includes(rawType as TransactionType) ? (rawType as TransactionType) : null;
  const categoryId = setType === "transfer" ? null : optionalId(formData, "categoryId");
  const paymentMethodId = optionalId(formData, "paymentMethodId");
  const autoAccept = formData.get("autoAccept") === "on";
  if (keyword.length < 2) return { error: "키워드를 2글자 이상 입력해주세요" };
  if (!setType && !categoryId && !paymentMethodId) return { error: "카테고리·종류·결제수단 중 하나는 정해주세요" };

  const ctx = await getAppContext();
  const values = { keyword, set_type: setType, category_id: categoryId, payment_method_id: paymentMethodId, auto_accept: autoAccept };
  const { error } = id
    ? await updateRule(ctx.db, id, values)
    : await addRule(ctx.db, { ledger_id: ctx.ledger.id, created_by: ctx.user.id, ...values });
  if (error) return { error: "규칙을 저장하지 못했어요" };
  refreshAll();
  redirect(str(formData, "back", 20) === "/inbox" ? "/inbox?done=rule" : "/settings/rules");
}

export async function deleteRuleAction(formData: FormData) {
  const id = requiredId(formData, "id");
  const { db } = await getAppContext();
  const { error } = await deleteRule(db, id);
  if (error) redirect("/settings/rules?error=delete");
  refreshAll();
  redirect("/settings/rules");
}

/* ───────── 고정지출 ───────── */

export async function saveRecurringAction(_: FormState, formData: FormData): Promise<FormState> {
  const id = optionalId(formData, "id");
  const name = str(formData, "name", 40);
  const keyword = str(formData, "keyword", 40) || name;
  const type = String(formData.get("type")) as TransactionType;
  const amount = parseAmount(String(formData.get("amount") ?? ""));
  const frequency = String(formData.get("frequency") ?? "monthly");
  const startDate = String(formData.get("startDate") ?? "");
  const endMode = String(formData.get("endMode") ?? "none");
  const endDate = endMode === "date" || endMode === "paid" || endMode === "balance" ? String(formData.get("endDate") ?? "") : null;
  const maxCount = endMode === "count" ? Number(formData.get("maxCount")) : null;
  const totalCount = endMode === "paid" ? Number(formData.get("totalCount")) : null;
  const autoCreate = formData.get("autoCreate") === "on";
  const ahead = Number(formData.get("aheadMonths") ?? 3);
  if (!name) return { error: "이름을 입력해주세요" };
  if (!TYPES.includes(type)) return { error: "종류를 골라주세요" };
  if (!amount) return { error: "금액을 입력해주세요" };
  if (frequency !== "weekly" && frequency !== "monthly" && frequency !== "yearly") return { error: "주기를 골라주세요" };
  if (!isRealDate(startDate)) return { error: "시작일을 확인해주세요" };
  if (endDate === "" && endMode !== "date") return { error: "남은 횟수를 확인해주세요" };
  if (totalCount !== null && (!Number.isInteger(totalCount) || totalCount < 1 || totalCount > 600)) return { error: "총 횟수는 1~600 사이로 정해주세요" };
  if (endDate !== null && (!isRealDate(endDate) || endDate < startDate)) return { error: "끝나는 날은 시작일 뒤로 정해주세요" };
  if (maxCount !== null && (!Number.isInteger(maxCount) || maxCount < 1 || maxCount > 600)) return { error: "횟수는 1~600 사이로 정해주세요" };
  if (!Number.isInteger(ahead) || ahead < 0 || ahead > 12) return { error: "미리 등록할 기간을 골라주세요" };

  const ctx = await getAppContext();
  const values = {
    name,
    memo: str(formData, "memo"),
    keyword,
    type,
    amount,
    day_of_month: Number(startDate.slice(8)),
    category_id: type === "transfer" ? null : optionalId(formData, "categoryId"),
    payment_method_id: optionalId(formData, "paymentMethodId"),
    active: true,
    frequency: frequency as "weekly" | "monthly" | "yearly",
    start_date: startDate,
    // 시작일이 지난 날짜여도 지난 내역은 만들지 않는다. 시작일은 몇 회차인지 세는 데만 쓴다
    create_from: todayIso(),
    end_date: endDate,
    max_count: maxCount,
    total_count: totalCount,
    auto_create: autoCreate,
    ahead_months: ahead,
    shift_holidays: autoCreate && formData.get("shiftHolidays") === "on",
  };
  const { error } = id ? await updateRecurring(ctx.db, id, values) : await addRecurring(ctx.db, { ledger_id: ctx.ledger.id, ...values });
  if (error) return { error: "저장하지 못했어요" };
  const generated = autoCreate ? await generateDueRecurring(ctx.db, ctx.ledger.id) : null;
  if (generated?.error) return { error: "반복은 저장했지만 내역을 미리 만들지 못했어요. 한 번 더 저장해주세요" };
  refreshAll();
  return { go: "/recurring" };
}

export async function deleteRecurringAction(formData: FormData) {
  const id = requiredId(formData, "id");
  const { db } = await getAppContext();
  const { error } = await deleteRecurring(db, id);
  if (error) redirect("/recurring?error=delete");
  refreshAll();
  redirect("/recurring");
}

/** 반복 결제가 아니라고 하면 다시 추천하지 않는다. restore 가 있으면 다시 추천한다 */
export async function dismissSuggestionAction(formData: FormData) {
  const keyword = str(formData, "keyword", 200);
  const { db, ledger } = await getAppContext();
  const { error } = keyword ? await (formData.has("restore") ? undismissSuggestion : dismissSuggestion)(db, ledger.id, keyword) : { error: true };
  if (error) redirect("/recurring?error=dismiss");
  refreshAll();
}

/** 감지된 후보를 고정지출로 등록 */
export async function acceptSuggestionAction(formData: FormData) {
  const name = str(formData, "merchant", 40);
  const keyword = str(formData, "keyword", 40) || name;
  const amount = parseAmount(String(formData.get("amount") ?? ""));
  const day = Math.min(31, Math.max(1, Number(formData.get("day")) || 1));
  if (!name || !amount) redirect("/recurring?error=suggest");
  const { db, ledger } = await getAppContext();
  const { error } = await addRecurring(db, { ledger_id: ledger.id, name, keyword, type: "expense", amount, day_of_month: day });
  if (error) redirect("/recurring?error=suggest");
  refreshAll();
  redirect("/recurring");
}

export type VoiceState = { ok: boolean; message: string; id?: string } | undefined;

/** "마트에서 3천원 결제했어" 같은 문장을 규칙으로 해석해 바로 추가한다 (AI 미사용, 무료) */
export async function recordVoiceAction(_prev: VoiceState, formData: FormData): Promise<VoiceState> {
  const text = str(formData, "text", 200);
  if (!text) return { ok: false, message: "추가할 내용을 말하거나 입력해주세요." };
  const today = todayIso();
  const parsed = parseVoice(text, today);
  if (!parsed) return { ok: false, message: "금액을 알아듣지 못했어요. 예: 마트에서 3천원 결제했어" };
  const ctx = await getAppContext();
  const [{ data: categories }, { data: rules }, { data: methods }, history] = await Promise.all([
    listCategories(ctx.db, ctx.ledger.id),
    listRules(ctx.db, ctx.ledger.id),
    listPaymentMethods(ctx.db, ctx.ledger.id),
    parsed.merchant ? merchantCategoryHistory(ctx.db, ctx.ledger.id).catch(() => null) : undefined,
  ]);
  // 분류에 필요한 정보를 못 읽었으면 엉뚱한 분류로 저장하지 않는다
  if (!categories || !rules || !methods || history === null) return { ok: false, message: "잠시 연결이 불안정해요. 다시 시도해주세요." };
  const guess = resolveVoiceEntry(text, today, parsed, categories, rules, methods, history);
  const { data, error } = await addTransaction(ctx.db, {
    ledger_id: ctx.ledger.id,
    type: parsed.type,
    amount: parsed.amount,
    occurred_on: parsed.occurredOn,
    occurred_time: parsed.occurredOn === todayIso() ? nowTime() : null,
    category_id: guess.categoryId,
    payment_method_id: guess.paymentMethodId,
    merchant: guess.merchant,
    title: guess.title,
    memo: "",
    created_by: ctx.user.id,
  });
  if (error || !data) return { ok: false, message: "저장하지 못했어요. 다시 시도해주세요." };
  notifyAdded(ctx, { type: parsed.type, amount: parsed.amount, occurredOn: parsed.occurredOn, memo: guess.title });
  refreshAll();
  const category = (categories ?? []).find((c) => c.id === guess.categoryId)?.name ?? "미분류";
  const day = parsed.occurredOn === todayIso() ? "" : ` (${Number(parsed.occurredOn.slice(5, 7))}/${Number(parsed.occurredOn.slice(8))})`;
  return { ok: true, id: (data as { id: string }).id, message: `${guess.title} ${formatSigned(parsed.amount, parsed.type)} · ${category}${day} 추가했어요.` };
}

/* ───────── 분류 규칙 제안 ───────── */

/** 규칙 키워드로 쓸 이름: 가게 이름, 없으면 숫자 없는 짧은 메모나 지출내역 */
function ruleKeyword(merchant: string | null | undefined, memo: string | null | undefined, title: string | null): string | null {
  const m = (merchant ?? "").trim();
  if (m.length >= 2 && m.length <= 40) return m;
  const t = (memo || title || "").trim();
  if (t.length >= 2 && t.length <= 20 && !/\d/.test(t)) return t;
  return null;
}

/** 카테고리를 바꿨고 그 가게에 맞는 규칙이 아직 없으면 제안용 쿼리 문자열 */
async function ruleSuggestQuery(ctx: AppContext, keyword: string | null, categoryId: string | null, before: string | null): Promise<string> {
  if (!keyword || !categoryId || categoryId === before) return "";
  const { data: rules } = await listRules(ctx.db, ctx.ledger.id);
  const k = keyword.normalize("NFKC").toLowerCase();
  if ((rules ?? []).some((r) => r.keyword.trim() && k.includes(r.keyword.trim().normalize("NFKC").toLowerCase()))) return "";
  return `suggest=${encodeURIComponent(keyword)}&cat=${categoryId}`;
}

export async function createRuleFromSuggestionAction(keyword: string, categoryId: string, autoAccept: boolean): Promise<{ ok: boolean; error?: string }> {
  const k = String(keyword ?? "").trim().slice(0, 40);
  if (k.length < 2 || !UUID.test(categoryId)) return { ok: false, error: "잘못된 요청이에요" };
  const ctx = await getAppContext();
  // 그사이 같은 가게 규칙이 생겼으면(배우자가 먼저 저장 등) 겹쳐 만들지 않는다
  const { data: rules, error: listError } = await listRules(ctx.db, ctx.ledger.id);
  if (listError || !rules) return { ok: false, error: "잠시 연결이 불안정해요. 다시 시도해주세요" };
  const nk = k.normalize("NFKC").toLowerCase();
  if (rules.some((r) => r.keyword.trim() && nk.includes(r.keyword.trim().normalize("NFKC").toLowerCase())))
    return { ok: false, error: "이미 이 가게에 맞는 규칙이 있어요. 설정 › 자동 분류 규칙에서 확인해주세요" };
  const { error } = await addRule(ctx.db, {
    ledger_id: ctx.ledger.id,
    created_by: ctx.user.id,
    keyword: k,
    set_type: null,
    category_id: categoryId,
    payment_method_id: null,
    auto_accept: autoAccept === true,
  });
  if (error) return { ok: false, error: "규칙을 만들지 못했어요" };
  refreshAll();
  return { ok: true };
}
