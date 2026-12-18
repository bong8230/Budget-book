import { getAppContext } from "@/app/_lib/context";
import { PageHeader } from "@/components/page-header";
import { InviteButton } from "./invite-button";

export const metadata = { title: "구성원 · 우리집 가계부" };

export default async function MemberSettingsPage() {
  const { user, ledger, members } = await getAppContext();
  return (
    <>
      <PageHeader title="구성원" back="/settings?group=ledger" />
      <div className="rounded-2xl border border-line bg-surface p-4">
        <h2 className="font-semibold">{ledger.name}</h2>
        <ul className="mt-2 divide-y divide-line text-sm">
          {members.map((m) => (
            <li key={m.userId} className="flex justify-between py-2">
              <span>{m.userId === user.id ? `${m.name} (나)` : m.name}</span>
              <span className="text-muted">{m.role === "owner" ? "만든 사람" : "멤버"}</span>
            </li>
          ))}
        </ul>
        {members.length < 2 && <InviteButton />}
      </div>
    </>
  );
}
