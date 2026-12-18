import { getAppContext } from "@/app/_lib/context";
import { PageHeader } from "@/components/page-header";
import { PushToggle } from "./push-toggle";

export const metadata = { title: "알림 · 우리집 가계부" };

export default async function NotificationSettingsPage() {
  const { ledger } = await getAppContext();
  return (
    <>
      <PageHeader title="알림" back="/settings?group=general" />
      <div className="rounded-2xl border border-line bg-surface p-4">
        <PushToggle ledgerId={ledger.id} />
      </div>
    </>
  );
}
