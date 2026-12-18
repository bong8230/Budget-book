import { getAppContext } from "@/app/_lib/context";
import { PageHeader } from "@/components/page-header";
import { DeleteAccount } from "./delete-account";
import { NameForm } from "./name-form";
import { SignOutButton } from "./sign-out-button";

export const metadata = { title: "계정 · 우리집 가계부" };

export default async function AccountSettingsPage() {
  const { user, members } = await getAppContext();
  return (
    <>
      <PageHeader title="계정" back="/settings?group=general" />
      <div className="rounded-2xl border border-line bg-surface p-4">
        <p className="text-sm text-muted">{user.email}</p>
        <NameForm current={members.find((m) => m.userId === user.id)?.name ?? ""} />
        <SignOutButton />
        <DeleteAccount lastMember={members.length <= 1} />
      </div>
    </>
  );
}
