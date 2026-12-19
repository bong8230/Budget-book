import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { releases } from "@/lib/changelog";
import { notifyUsers, type PushPayload } from "@/lib/push/notify";
import { authorizedCron } from "@/lib/recurring/cron-auth";

export const runtime = "nodejs";

const MESSAGES: Record<"success" | "failure", PushPayload> = {
  success: { title: "새 버전이 배포됐어요", body: "앱을 닫았다가 다시 열면 적용돼요.", url: "/" },
  failure: { title: "배포 실패", body: "테스트나 배포, 배포 후 확인 중에 실패했어요. GitHub Actions 기록을 확인해주세요.", url: "/" },
};

/** GitHub Actions 가 배포 결과를 알린다. 성공은 가계부 모두, 실패는 만든 사람만 */
export async function POST(request: Request) {
  const secret = process.env.DEPLOY_NOTIFY_SECRET;
  const ledgerId = process.env.DEPLOY_NOTIFY_LEDGER_ID;
  if (!secret || !ledgerId) return NextResponse.json({ error: "Not configured" }, { status: 503 });
  if (!authorizedCron(request.headers.get("authorization"), secret)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = (await request.json().catch(() => null)) as { status?: unknown } | null;
  const status = body?.status;
  if (status !== "success" && status !== "failure") return NextResponse.json({ error: "Invalid status" }, { status: 400 });

  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
  const { data, error } = await db.from("ledger_members").select("user_id,role").eq("ledger_id", ledgerId);
  if (error || !data) return NextResponse.json({ error: "Unable to load recipients" }, { status: 500 });

  const recipients = data.filter((m) => status === "success" || m.role === "owner").map((m) => m.user_id as string);
  const result = await notifyUsers(ledgerId, recipients, status === "success" ? { ...MESSAGES.success, ...releases[0]?.notice } : MESSAGES.failure);
  return NextResponse.json(result, { status: result.failed ? 502 : 200, headers: { "Cache-Control": "no-store" } });
}
