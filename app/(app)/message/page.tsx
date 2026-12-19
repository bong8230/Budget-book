import { getAppContext, memberName } from "@/app/_lib/context";
import { PageHeader } from "@/components/page-header";
import { listMessages } from "@/lib/db/messages";
import { MessageForm } from "./message-form";

export const metadata = { title: "메시지 · 우리집 가계부" };

const when = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

export default async function MessagePage() {
  const { db, user, ledger, members } = await getAppContext();
  const others = members.filter((m) => m.userId !== user.id);
  const { data: messages, error } = await listMessages(db, ledger.id);

  return (
    <>
      <PageHeader title="메시지" back="/" />
      {others.length > 0 ? (
        <>
          <p className="-mt-2 mb-3 px-1 text-sm text-muted">{others.map((m) => `${m.name}님`).join(", ")}의 휴대폰에 알림으로 보내요.</p>
          <MessageForm />
        </>
      ) : (
        <p className="rounded-2xl border border-line bg-surface p-6 text-center text-sm text-muted">가계부를 함께 쓰는 사람이 있어야 보낼 수 있어요.</p>
      )}
      {error && <p role="alert" className="mt-6 text-sm text-expense">지난 메시지를 불러오지 못했어요.</p>}
      {messages && messages.length > 0 && (
        <section className="mt-6">
          <h2 className="px-1 text-sm font-semibold">최근 메시지</h2>
          <ul className="mt-1 divide-y divide-line border-y border-line">
            {messages.map((m) => (
              <li key={m.id} className="px-1 py-2.5">
                <p className="flex justify-between gap-2 text-xs text-muted">
                  <span className={m.sender_id === user.id ? "" : "font-semibold text-accent"}>{memberName(members, m.sender_id, user.id)}</span>
                  <time dateTime={m.created_at} className="tabular">{when.format(new Date(m.created_at))}</time>
                </p>
                <p className="mt-0.5 break-words">{m.body}</p>
              </li>
            ))}
          </ul>
          <p className="mt-2 px-1 text-xs text-muted">30일이 지난 메시지는 지워져요.</p>
        </section>
      )}
    </>
  );
}
