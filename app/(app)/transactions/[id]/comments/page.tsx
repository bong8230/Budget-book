import Link from "next/link";
import { notFound } from "next/navigation";
import { getAppContext, memberName } from "@/app/_lib/context";
import { dayLabel, dayUrl, formatSigned } from "@/components/format";
import { PageHeader } from "@/components/page-header";
import { listComments } from "@/lib/db/comments";
import { listCategories, listPaymentMethods } from "@/lib/db/queries";
import type { Transaction } from "@/lib/db/types";
import { entryParts } from "@/lib/report/memo-parts";
import { CommentForm } from "./comment-form";

export const metadata = { title: "댓글 · 우리집 가계부" };

const when = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

export default async function CommentsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { db, user, ledger, members } = await getAppContext();
  const [{ data: tx }, { data: comments, error }, { data: categories }, { data: methods }] = await Promise.all([
    db.from("transactions").select("*").eq("id", id).eq("ledger_id", ledger.id).maybeSingle<Transaction>(),
    listComments(db, id),
    listCategories(db, ledger.id),
    listPaymentMethods(db, ledger.id),
  ]);
  if (!tx) notFound();
  const entry = entryParts(tx);
  const last = comments?.at(-1);
  const asked = last !== undefined && last.sender_id !== user.id;
  const details = [
    dayLabel(tx.occurred_on, true),
    tx.occurred_time?.slice(0, 5) ?? entry.time,
    (categories ?? []).find((c) => c.id === tx.category_id)?.name ?? (tx.type === "transfer" ? "이체" : "미분류"),
    (methods ?? []).find((m) => m.id === tx.payment_method_id)?.name ?? entry.payment,
    `${memberName(members, tx.created_by, user.id)} 입력`,
  ].filter(Boolean);

  return (
    <>
      <PageHeader title="댓글" back={dayUrl(tx.occurred_on)}>
        <Link href={`/transactions/${tx.id}`} className="py-2 text-sm text-accent">
          내역 수정
        </Link>
      </PageHeader>
      <section aria-label="내역" className="rounded-2xl border border-line bg-surface p-4">
        <div className="flex items-start justify-between gap-3">
          <p className="min-w-0 font-semibold break-words">
            {entry.title || "이름 없음"}
            {entry.note && <span className="ml-1.5 text-sm font-normal text-muted">{entry.note}</span>}
          </p>
          <p className="tabular shrink-0 font-bold">{formatSigned(Number(tx.amount), tx.type)}</p>
        </div>
        <p className="mt-1 text-xs text-muted">{details.join(" · ")}</p>
      </section>

      {error && <p role="alert" className="mt-4 text-sm text-expense">댓글을 불러오지 못했어요.</p>}
      {comments && comments.length > 0 && (
        <ul aria-label="댓글 목록" className="mt-4 divide-y divide-line border-y border-line">
          {comments.map((c) => (
            <li key={c.id} className="px-1 py-2.5">
              <p className="flex justify-between gap-2 text-xs text-muted">
                <span className={c.sender_id === user.id ? "" : "font-semibold text-accent"}>{memberName(members, c.sender_id, user.id)}</span>
                <time dateTime={c.created_at} className="tabular">{when.format(new Date(c.created_at))}</time>
              </p>
              <p className="mt-0.5 break-words">{c.body}</p>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-5">
        {/* 답한 뒤에는 답하기 칸이 댓글 칸으로 바뀐다 */}
        <CommentForm
          key={asked ? `answer-${last.id}` : "comment"}
          id={tx.id}
          answer={asked ? { title: entry.title, categoryId: tx.category_id, categories: (categories ?? []).filter((c) => c.type === tx.type).map((c) => ({ id: c.id, name: c.name })) } : undefined}
        />
      </div>
    </>
  );
}
