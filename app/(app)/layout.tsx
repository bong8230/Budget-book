import { Suspense } from "react";
import { AddButton, BottomNav } from "@/components/bottom-nav";
import { NavFeedback } from "@/components/nav-feedback";
import { PageTransition } from "@/components/page-transition";
import { PushRestore } from "@/components/push-restore";
import { RealtimeRefresh } from "@/components/realtime-refresh";
import { getAppContext } from "@/app/_lib/context";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { ledger } = await getAppContext();

  return (
    <>
      <main className="safe-top mx-auto max-w-md px-4 pb-28">
        <PageTransition>{children}</PageTransition>
      </main>
      <Suspense>
        <NavFeedback />
      </Suspense>
      <AddButton />
      <BottomNav />
      <RealtimeRefresh ledgerId={ledger.id} />
      <PushRestore ledgerId={ledger.id} />
    </>
  );
}
