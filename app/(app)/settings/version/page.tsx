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
        {releases.map((release) => (
          <section key={release.version} aria-label={`버전 ${release.version}`} className="rounded-2xl border border-line bg-surface p-4">
            <div className="tabular flex items-baseline justify-between">
              <h2 className="font-semibold">{release.version}</h2>
              <time dateTime={release.date} className="text-xs text-muted">
                {release.date.replaceAll("-", ".")}
              </time>
            </div>
            <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm marker:text-muted">
              {release.changes.map((change) => (
                <li key={change}>{change}</li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </>
  );
}
