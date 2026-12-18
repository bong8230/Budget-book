import { PageHeader } from "@/components/page-header";
import { appVersion, releases } from "@/lib/changelog";

export const metadata = { title: "버전 · 우리집 가계부" };

export default function VersionPage() {
  return (
    <>
      <PageHeader title="버전" back="/settings?group=general" />
      <p className="mb-4 px-1 text-sm text-muted">
        지금 쓰는 버전은 <b className="tabular text-ink">{appVersion}</b>이에요.
      </p>
      <div className="space-y-3">
        {releases.map((release, i) => (
          <details key={release.version} open={i === 0} className="group rounded-2xl border border-line bg-surface">
            <summary className="tabular flex min-h-12 cursor-pointer list-none items-center gap-3 px-4 [&::-webkit-details-marker]:hidden">
              <h2 className="font-semibold">{release.version}</h2>
              <time dateTime={release.date} className="ml-auto text-xs text-muted">
                {release.date.replaceAll("-", ".")}
              </time>
              <span aria-hidden className="text-muted transition-transform group-open:rotate-90">
                ›
              </span>
            </summary>
            <ul className="list-disc space-y-1.5 pr-4 pb-4 pl-9 text-sm marker:text-muted">
              {release.changes.map((change) => (
                <li key={change}>{change}</li>
              ))}
            </ul>
          </details>
        ))}
      </div>
    </>
  );
}
