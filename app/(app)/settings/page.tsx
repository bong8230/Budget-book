import Link from "next/link";
import { cookies } from "next/headers";
import { getAppContext } from "@/app/_lib/context";
import { ConfirmButton } from "@/components/form-bits";
import { formatWon, monthKey, monthLabel } from "@/components/format";
import { getMonthlyBudget, listJoinRequests } from "@/lib/db/queries";
import { DESIGN_COOKIE, designLabels, parseDesign, parseTheme, THEME_COOKIE, themeLabels } from "@/lib/theme";
import { approveJoinAction, rejectJoinAction } from "../actions";

export const metadata = { title: "설정 · 우리집 가계부" };

type Row = { href: string; title: string; desc: string };

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ welcome?: string }> }) {
  const { welcome } = await searchParams;
  const store = await cookies();
  const theme = themeLabels[parseTheme(store.get(THEME_COOKIE)?.value)];
  const design = designLabels[parseDesign(store.get(DESIGN_COOKIE)?.value)];
  const { db, user, ledger, members } = await getAppContext();
  const month = monthKey();
  const isOwner = members.find((m) => m.userId === user.id)?.role === "owner";
  const [{ data: budget }, requests] = await Promise.all([
    getMonthlyBudget(db, ledger.id, `${month}-01`),
    isOwner ? listJoinRequests(db, ledger.id).catch(() => []) : Promise.resolve([]),
  ]);

  const groups: { title: string; rows: Row[] }[] = [
    {
      title: "일반",
      rows: [
        { href: "/settings/display", title: "화면 설정", desc: `테마 ${theme} · 디자인 ${design}` },
        { href: "/settings/notifications", title: "알림", desc: "이 기기에서 푸시 알림 켜고 끄기" },
        { href: "/settings/account", title: "계정", desc: "내 이름, 로그아웃, 회원 탈퇴" },
      ],
    },
    {
      title: "금액",
      rows: [
        { href: "/settings/budget", title: "월 예산", desc: `${monthLabel(month)} ${budget ? formatWon(Number(budget.amount)) : "아직 정하지 않았어요"}` },
        { href: "/settings/payment-methods", title: "결제수단", desc: "카드·통장 목록과 알림 키워드" },
        { href: "/recurring", title: "반복·할부", desc: "반복 결제 자동 등록, 진행 중인 할부" },
      ],
    },
    {
      title: "가계부 관리",
      rows: [
        { href: "/settings/members", title: "구성원", desc: members.length < 2 ? "배우자 초대하기" : members.map((m) => m.name).join(", ") },
        { href: "/settings/categories", title: "카테고리", desc: "지출·수입 카테고리 추가, 이름 바꾸기, 삭제" },
        { href: "/settings/rules", title: "자동 분류 규칙", desc: "가져온 내역을 카테고리로 자동 분류" },
        { href: "/settings/import", title: "자동 가져오기", desc: "은행·카드 알림을 가계부로 보내기" },
        { href: "/settings/data", title: "데이터 내보내기", desc: "모든 거래를 CSV 파일로 받기" },
      ],
    },
  ];

  return (
    <div className="space-y-6">
      <h1 className="px-1 text-lg font-bold">설정</h1>

      {welcome && (
        <div className="rounded-2xl bg-accent p-4 text-sm text-accent-ink">
          <p>가계부를 만들었어요! 배우자를 초대하고 월 예산을 정해보세요.</p>
          <p className="mt-2 flex gap-4 font-semibold underline underline-offset-2">
            <Link href="/settings/members">초대하기</Link>
            <Link href="/settings/budget">예산 정하기</Link>
          </p>
        </div>
      )}

      {requests.length > 0 && (
        <ul className="space-y-2" aria-label="참여 요청">
          {requests.map((r) => (
            <li key={r.id} className="rounded-2xl border border-accent bg-surface p-4 text-sm">
              <p>
                <b>{r.displayName}</b>님이 가계부 참여를 요청했어요
              </p>
              <div className="mt-2 flex gap-2">
                <form action={approveJoinAction} className="flex-1">
                  <input type="hidden" name="id" value={r.id} />
                  <button type="submit" className="h-10 w-full rounded-xl bg-accent font-semibold text-accent-ink">
                    승인
                  </button>
                </form>
                <form action={rejectJoinAction} className="flex-1">
                  <input type="hidden" name="id" value={r.id} />
                  <ConfirmButton message={`${r.displayName}님의 참여 요청을 거절할까요?`} className="h-10 w-full rounded-xl border border-line font-semibold">
                    거절
                  </ConfirmButton>
                </form>
              </div>
            </li>
          ))}
        </ul>
      )}

      {groups.map((group) => (
        <section key={group.title} aria-label={group.title}>
          <h2 className="mb-2 px-1 text-sm font-semibold text-muted">{group.title}</h2>
          <nav aria-label={`${group.title} 설정`} className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
            {group.rows.map((row) => (
              <Link key={row.href} href={row.href} className="flex items-center justify-between gap-3 px-4 py-3 active:bg-surface-2">
                <span className="min-w-0">
                  <span className="block">{row.title}</span>
                  <span className="block truncate text-xs text-muted">{row.desc}</span>
                </span>
                <span aria-hidden className="text-muted">
                  ›
                </span>
              </Link>
            ))}
          </nav>
        </section>
      ))}

      <p className="px-1 pb-2 text-center text-xs text-muted">
        <Link href="/privacy" className="underline">
          개인정보 처리 안내
        </Link>
      </p>
    </div>
  );
}
