import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/db/server";
import { getMyLedgerWithMembers } from "@/lib/db/queries";
import { normalizeStartDay } from "@/lib/period";
import type { Ledger } from "@/lib/db/types";

export type Member = { userId: string; role: "owner" | "member"; name: string };

/** 로그인한 사용자와 그 사용자의 가계부. 없으면 로그인·온보딩으로 보낸다 */
export const getAppContext = cache(async () => {
  const db = await createClient();
  // 화면을 열 때마다 인증 서버를 다녀오지 않도록 토큰 서명만 확인한다. 데이터 접근은 RLS 가 막는다
  const { data: auth } = await db.auth.getClaims();
  if (!auth) redirect("/login");
  const user = { id: auth.claims.sub, email: auth.claims.email };

  const { data: ledger, error } = await getMyLedgerWithMembers(db);
  // 조회 실패를 가계부 없음으로 보면 온보딩과 홈 사이를 계속 오간다
  if (error) throw error;
  if (!ledger) redirect("/onboarding");

  const members: Member[] = (ledger.ledger_members ?? []).map((m: { user_id: string; role: "owner" | "member"; display_name?: string | null }) => ({
    userId: m.user_id,
    role: m.role,
    name: m.display_name || (m.user_id === user.id ? (user.email?.split("@")[0] ?? "나") : "배우자"),
  }));

  return { db, user, ledger: ledger as Ledger, members, startDay: normalizeStartDay((ledger as Ledger).month_start_day) };
});

export function memberName(members: Member[], userId: string | null, meId: string): string {
  if (!userId) return "탈퇴한 멤버";
  if (userId === meId) return "나";
  return members.find((m) => m.userId === userId)?.name ?? "배우자";
}
