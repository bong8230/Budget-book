import { getAppContext } from "@/app/_lib/context";
import { PageHeader } from "@/components/page-header";
import { listDeviceTokens, listImportBlocks } from "@/lib/db/queries";
import { ImportBlocks } from "./blocks";
import { DeviceTokens, type DeviceRow } from "./device-tokens";
import { ImportGuide } from "./import-guide";

export const metadata = { title: "자동 가져오기 · 우리집 가계부" };

export default async function ImportSettingsPage() {
  const { db, ledger } = await getAppContext();
  const [{ data: devices }, blocks] = await Promise.all([
    listDeviceTokens(db, ledger.id),
    listImportBlocks(db, ledger.id),
  ]);
  return (
    <>
      <PageHeader title="자동 가져오기" back="/settings?group=ledger" />
      <div className="rounded-2xl border border-line bg-surface p-4">
        <p className="text-sm text-muted">
          은행·카드의 입출금 알림을 이 가계부로 보내면 확인 대기함에 쌓여요. 폰마다 토큰을 하나씩 만드세요.
        </p>
        <DeviceTokens ledgerId={ledger.id} initial={(devices ?? []) as DeviceRow[]} />
        <ImportGuide />
      </div>
      <ImportBlocks items={blocks.data ?? []} loadFailed={Boolean(blocks.error)} />
    </>
  );
}
