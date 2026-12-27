import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { shiftMonth, todayIso } from "@/components/format";
import { listTransactionsRange } from "@/lib/db/queries";
import { normalizeStartDay, periodOf, periodProgress, periodRange } from "@/lib/period";
import { notifyUsers } from "@/lib/push/notify";
import { authorizedCron } from "@/lib/recurring/cron-auth";
import { monthlySummary } from "@/lib/report/summary";

export const runtime = "nodejs";
export const maxDuration = 60;
/** 새 달의 첫날에 보낸다. 그날 실패하면 사흘째까지 다시 시도한다 */
const SEND_DAYS = 3;
/** 보내기 시작하고 이만큼 지나도 끝난 기록이 없으면 중간에 멈춘 것으로 본다 (maxDuration 보다 길게) */
const STALE_MS = 10 * 60 * 1000;

/** 매일 아침 실행. 가계부마다 달 시작일이 달라서, 한 달이 막 끝난 가계부에만 결산 알림을 보낸다 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return NextResponse.json({ error: "Cron is not configured" }, { status: 503 });
  if (!authorizedCron(request.headers.get("authorization"), secret)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });

  // 알림 받을 기기가 있는 가계부만 본다
  const subscriptions = await db.from("push_subscriptions").select("ledger_id");
  if (subscriptions.error) return NextResponse.json({ error: "Unable to load recipients" }, { status: 500 });
  const ids = [...new Set((subscriptions.data ?? []).map((s) => s.ledger_id as string))];
  const ledgers = ids.length ? await db.from("ledgers").select("id,month_start_day,ledger_members(user_id)").in("id", ids) : { data: [], error: null };
  if (ledgers.error) return NextResponse.json({ error: "Unable to load ledgers" }, { status: 500 });

  const today = todayIso();
  let sent = 0;
  let failed = 0;
  for (const ledger of ledgers.data ?? []) {
    const startDay = normalizeStartDay(ledger.month_start_day);
    const current = periodOf(today, startDay);
    if (periodProgress(today, current, startDay).elapsed > SEND_DAYS) continue;
    const month = shiftMonth(current, -1);
    const key = { ledger_id: ledger.id as string, month: `${month}-01` };
    try {
      const [rows, categories] = await Promise.all([
        listTransactionsRange(db, key.ledger_id, shiftMonth(month, -1), month, startDay),
        db.from("categories").select("id,name").eq("ledger_id", key.ledger_id),
      ]);
      if (rows.error || categories.error) throw new Error("load");
      const summary = monthlySummary(
        (rows.data ?? []).map((r) => ({ ...r, amount: Number(r.amount) })),
        month,
        startDay,
        new Map((categories.data ?? []).map((c) => [c.id as string, c.name as string])),
      );
      if (!summary) continue;
      // 먼저 기록해 같은 달을 두 번 보내지 않는다. 한 대에도 못 보냈으면 지워서 내일 다시 시도한다
      const now = Date.now();
      const sentAt = new Date(now).toISOString();
      const claim = await db.from("monthly_summaries").insert({ ...key, sent_at: sentAt });
      if (claim.error?.code === "23505") {
        // 이미 보냈거나 지금 보내는 중이면 넘어가고, 전에 보내다 멈춘 것이면 이어받는다
        const retry = await db.from("monthly_summaries").update({ sent_at: sentAt }).match(key).is("delivered_at", null).lt("sent_at", new Date(now - STALE_MS).toISOString()).select("month");
        if (retry.error) throw new Error("claim");
        if (!retry.data?.length) {
          // 달 시작일을 바꾸면 같은 이름의 달이 다시 끝난다. 이 달이 끝나기 전에 보낸 것은 바꾸기 전 기간의 결산이라 새로 보낸다
          const ended = new Date(`${periodRange(month, startDay).end}T00:00:00+09:00`).toISOString();
          const moved = await db.from("monthly_summaries").update({ sent_at: sentAt, delivered_at: null }).match(key).lt("sent_at", ended).select("month");
          if (moved.error) throw new Error("claim");
          if (!moved.data?.length) continue;
        }
      } else if (claim.error) throw new Error("claim");
      const members = (ledger.ledger_members as { user_id: string }[]).map((m) => m.user_id);
      const result = await notifyUsers(key.ledger_id, members, { ...summary, url: `/reports?month=${month}`, tag: `summary-${month}` }).catch(() => ({ attempted: 0, failed: 1, expired: 0 }));
      if (result.attempted - result.failed - result.expired > 0) {
        sent++;
        const done = { delivered_at: new Date().toISOString() };
        const saved = await db.from("monthly_summaries").update(done).match(key);
        // 끝까지 기록하지 못하면 내일 한 번 더 보내게 된다. 오류로 알린다
        if (saved.error && (await db.from("monthly_summaries").update(done).match(key)).error) failed++;
      } else {
        failed++;
        await db.from("monthly_summaries").delete().match(key);
      }
    } catch {
      failed++;
    }
  }
  return NextResponse.json({ sent, failed }, { status: failed ? 503 : 200, headers: { "Cache-Control": "no-store" } });
}
