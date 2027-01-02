import Link from "next/link";

type Notice = { id: string; title: string; body: string; url: string; created_at: string };

const time = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", month: "long", day: "numeric", weekday: "short", hour: "numeric", minute: "2-digit" });

/** 앱으로 받은 알림 기록 */
export function Notices({ items }: { items: Notice[] }) {
  if (items.length === 0) {
    return <p className="rounded-2xl border border-line bg-surface p-8 text-center text-sm text-muted">아직 받은 알림이 없어요. 앞으로 오는 알림이 여기에 쌓여요.</p>;
  }
  return (
    <ul aria-label="받은 알림" className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
      {items.map((n) => (
        <li key={n.id}>
          <Link href={/^\/(?!\/)/.test(n.url) ? n.url : "/"} className="block px-4 py-3 active:bg-surface-2">
            <span className="block text-[15px] font-semibold">{n.title}</span>
            <span className="block text-sm break-words">{n.body}</span>
            <time dateTime={n.created_at} className="tabular mt-0.5 block text-xs text-muted">
              {time.format(new Date(n.created_at))}
            </time>
          </Link>
        </li>
      ))}
    </ul>
  );
}
