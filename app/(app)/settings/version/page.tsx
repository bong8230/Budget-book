import { PageHeader } from "@/components/page-header";
import { appVersion, releases, type Release } from "@/lib/changelog";

export const metadata = { title: "버전 · 우리집 가계부" };

const dots = (date: string) => date.replaceAll("-", ".");

/** 최신 버전만 펼치고, 이전 버전은 배포한 날짜별로 묶어 접어 둔다 */
export default function VersionPage() {
  const [latest, ...older] = releases;
  const days = [...Map.groupBy(older, (r) => r.date)];
  return (
    <>
      <PageHeader title="버전" back="/settings?group=general" />
      <p className="mb-4 px-1 text-sm text-muted">
        지금 쓰는 버전은 <b className="tabular text-ink">{appVersion}</b>이에요.
      </p>
      <section className="rounded-2xl border border-line bg-surface p-4">
        <div className="tabular mb-2 flex items-baseline justify-between">
          <h2 className="font-semibold">{latest.version}</h2>
          <time dateTime={latest.date} className="text-xs text-muted">
            {dots(latest.date)}
          </time>
        </div>
        <Changes release={latest} />
      </section>
      <h2 className="mt-6 mb-2 px-1 text-sm font-semibold text-muted">이전 버전</h2>
      <div className="divide-y divide-line rounded-2xl border border-line bg-surface">
        {days.map(([date, list]) => (
          <details key={date} className="group">
            <summary className="tabular flex min-h-12 cursor-pointer list-none items-center gap-3 px-4 [&::-webkit-details-marker]:hidden">
              <time dateTime={date}>{dots(date)}</time>
              <span className="ml-auto text-xs text-muted">{list.length > 1 ? `${list.at(-1)!.version} ~ ${list[0].version}` : list[0].version}</span>
              <span aria-hidden className="text-muted transition-transform group-open:rotate-90">
                ›
              </span>
            </summary>
            <div className="space-y-4 px-4 pb-4">
              {list.map((release) => (
                <section key={release.version}>
                  <h3 className="tabular mb-1 text-sm font-semibold">{release.version}</h3>
                  <Changes release={release} />
                </section>
              ))}
            </div>
          </details>
        ))}
      </div>
    </>
  );
}

function Changes({ release }: { release: Release }) {
  return (
    <ul className="list-disc space-y-1.5 pl-5 text-sm marker:text-muted">
      {release.changes.map((change) => (
        <li key={change}>{change}</li>
      ))}
    </ul>
  );
}
