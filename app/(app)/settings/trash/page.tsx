import { entryParts } from "@/lib/report/memo-parts";
import Link from "next/link";
import { getAppContext, memberName } from "@/app/_lib/context";
import { ConfirmButton } from "@/components/form-bits";
import { formatSigned } from "@/components/format";
import { PageHeader } from "@/components/page-header";
import { listTrash, remainingDays } from "@/lib/db/trash";
import { purgeAction, restoreAction } from "./actions";

export const metadata = { title: "휴지통 · 우리집 가계부" };

const messages = new Map([
  ["restored", "내역을 복구했어요."],
  ["purged", "내역을 완전히 삭제했어요."],
  ["conflict", "같은 할부 회차나 반복 날짜에 이미 내역이 있어요. 기존 내역을 확인해주세요."],
  ["missing", "보관 기간이 지났거나 이미 처리한 내역이에요."],
  ["failed", "처리하지 못했어요. 다시 시도해주세요."],
]);

export default async function TrashPage({ searchParams }: { searchParams: Promise<{ page?: string; result?: string }> }) {
  const params = await searchParams;
  const page = /^\d{1,6}$/.test(params.page ?? "") ? Math.max(1, Number(params.page)) : 1;
  const { db, user, ledger, members } = await getAppContext();
  const { entries, hasNext } = await listTrash(db, ledger.id, page);
  const now = Date.now();
  const message = messages.get(params.result ?? "");
  const success = params.result === "restored" || params.result === "purged";

  return (
    <>
      <PageHeader title="휴지통" back="/settings?group=ledger" />
      <p className="mb-4 text-sm text-muted">삭제한 내역은 30일 동안 복구할 수 있어요. 이후에는 자동으로 완전히 삭제돼요.</p>
      {message && (
        <p role={success ? "status" : "alert"} className={`mb-3 text-sm ${success ? "text-accent" : "text-expense"}`}>
          {message}
        </p>
      )}
      {entries.length === 0 ? (
        <p className="rounded-2xl border border-line bg-surface p-8 text-center text-sm text-muted">
          {page === 1 ? "휴지통이 비어 있어요." : "이 페이지에 남은 내역이 없어요."}
        </p>
      ) : (
        <ul className="divide-y divide-line rounded-2xl border border-line bg-surface">
          {entries.map(({ id, data, deleted_at, deleted_by }) => (
            <li key={id} className="px-4 pt-4 pb-1">
              <div className="flex justify-between gap-3">
                <span className="min-w-0 font-semibold break-all">{entryParts(data).title || "내역"}</span>
                <span className="tabular shrink-0 font-semibold">{formatSigned(data.amount, data.type)}</span>
              </div>
              <p className="mt-1 text-xs text-muted">
                {data.occurred_on} · {memberName(members, deleted_by, user.id)} 삭제 · {remainingDays(deleted_at, now)}일 남음
              </p>
              <div className="flex items-center justify-end gap-5 text-sm">
                <form action={purgeAction}>
                  <input type="hidden" name="id" value={id} />
                  <ConfirmButton message="이 내역을 완전히 삭제할까요? 삭제하면 다시 복구할 수 없어요." className="min-h-11 text-expense disabled:opacity-50">
                    완전 삭제
                  </ConfirmButton>
                </form>
                <form action={restoreAction}>
                  <input type="hidden" name="id" value={id} />
                  <button type="submit" className="min-h-11 font-semibold text-accent">복구</button>
                </form>
              </div>
            </li>
          ))}
        </ul>
      )}
      {(page > 1 || hasNext) && (
        <nav aria-label="휴지통 페이지" className="mt-4 flex justify-between text-sm text-accent">
          {page > 1 && <Link href={`/settings/trash?page=${page - 1}`}>이전</Link>}
          {hasNext && <Link className="ml-auto" href={`/settings/trash?page=${page + 1}`}>다음</Link>}
        </nav>
      )}
    </>
  );
}
