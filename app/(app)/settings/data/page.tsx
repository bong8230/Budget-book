import { PageHeader } from "@/components/page-header";

export const metadata = { title: "데이터 내보내기 · 우리집 가계부" };

export default function DataSettingsPage() {
  return (
    <>
      <PageHeader title="데이터 내보내기" back="/settings?group=ledger" />
      <div className="rounded-2xl border border-line bg-surface p-4">
        <p className="text-sm text-muted">가계부의 모든 거래를 엑셀에서 열 수 있는 CSV 파일로 받아요.</p>
        <a href="/api/export?format=csv" download className="mt-3 grid h-11 place-items-center rounded-xl border border-line font-semibold">
          CSV 내보내기
        </a>
      </div>
    </>
  );
}
