import { cookies } from "next/headers";
import { parseTimeInput, TIME_INPUT_COOKIE } from "@/lib/time-input";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getAppContext, memberName } from "@/app/_lib/context";
import { toOptions, toPaymentOptions } from "@/app/_lib/rows";
import { memoHistory, titleHistory } from "@/lib/categorize/memo";
import { entryParts, splitMemoTime } from "@/lib/report/memo-parts";
import { listCategories, listRecentEntries, listPaymentMethods } from "@/lib/db/queries";
import { listComments } from "@/lib/db/comments";
import type { Transaction } from "@/lib/db/types";
import { TransactionForm } from "@/components/transaction-form";
import { PageHeader } from "@/components/page-header";
import { deleteTransactionAction, updateTransactionAction } from "../../actions";

export const metadata = { title: "내역 수정 · 우리집 가계부" };

export default async function EditTransactionPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const { id } = await params;
  const { error } = await searchParams;
  const { db, user, ledger, members } = await getAppContext();
  const [{ data: tx }, { data: categories }, { data: methods }, { data: memos }, { data: comments }] = await Promise.all([
    db.from("transactions").select("*").eq("id", id).eq("ledger_id", ledger.id).maybeSingle<Transaction>(),
    listCategories(db, ledger.id),
    listPaymentMethods(db, ledger.id),
    listRecentEntries(db, ledger.id),
    listComments(db, id),
  ]);
  if (!tx) notFound();
  // 가져온 내역은 시간이 메모 안에 있다. 시간 칸에 옮겨 보여 주고, 저장하면 그대로 나뉜다
  const { title, memo } = entryParts(tx);
  const split = tx.occurred_time ? { memo, time: tx.occurred_time.slice(0, 5) } : splitMemoTime(memo);

  return (
    <>
      <PageHeader title="내역 수정" back={`/transactions?month=${tx.occurred_on.slice(0, 7)}&day=${tx.occurred_on}`}>
        <form action={deleteTransactionAction}>
          <input type="hidden" name="id" value={tx.id} />
          <input type="hidden" name="day" value={tx.occurred_on} />
          <button type="submit" className="text-sm text-expense" title="휴지통으로 이동합니다. 30일 동안 복구할 수 있어요.">
            삭제
          </button>
        </form>
      </PageHeader>
      {error === "delete" && (
        <p role="alert" className="mb-3 rounded-xl border border-line bg-surface p-3 text-sm text-expense">
          삭제하지 못했어요. 다시 시도해주세요.
        </p>
      )}
      <p className="-mt-3 mb-1.5 flex items-center justify-between px-1 text-xs text-muted">
        {memberName(members, tx.created_by, user.id)} 입력
        <Link href={`/transactions/${tx.id}/comments`} className="py-1.5 pl-3 text-sm font-semibold text-accent">
          {comments?.length ? `댓글 ${comments.length}` : "댓글로 물어보기"}
        </Link>
      </p>
      <TransactionForm
        categories={toOptions(categories ?? [])}
        paymentMethods={toPaymentOptions(methods ?? [])}
        action={updateTransactionAction}
        allowTime
        timeMode={parseTimeInput((await cookies()).get(TIME_INPUT_COOKIE)?.value)}
        hidden={{ id: tx.id }}
        memoCategories={memoHistory(memos ?? [])}
        titles={titleHistory(memos ?? [])}
        initial={{
          type: tx.type,
          amount: Number(tx.amount),
          occurredOn: tx.occurred_on,
          categoryId: tx.category_id,
          paymentMethodId: tx.payment_method_id,
          // 이름 없이 메모만 있는 내역은 메모 칸에만 보여 준다
          title: tx.title === "" ? "" : title,
          memo: split.memo,
          occurredTime: split.time,
        }}
      />
    </>
  );
}
