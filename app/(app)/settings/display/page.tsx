import { cookies } from "next/headers";
import { PageHeader } from "@/components/page-header";
import { DESIGN_COOKIE, parseDesign, parseTheme, THEME_COOKIE } from "@/lib/theme";
import { DesignPicker, ThemePicker, TimeInputPicker } from "./theme-picker";
import { parseTimeInput, TIME_INPUT_COOKIE } from "@/lib/time-input";

export const metadata = { title: "화면 설정 · 우리집 가계부" };

export default async function DisplaySettingsPage() {
  const store = await cookies();
  return (
    <>
      <PageHeader title="화면 설정" back="/settings?group=general" />
      <p className="mb-4 px-1 text-sm text-muted">이 기기에만 적용돼요.</p>
      <div className="space-y-6">
        <section>
          <h2 className="mb-2 px-1 text-sm font-semibold text-muted">화면 테마</h2>
          <div className="rounded-2xl border border-line bg-surface p-4">
            <ThemePicker current={parseTheme(store.get(THEME_COOKIE)?.value)} />
          </div>
        </section>
        <section>
          <h2 className="mb-2 px-1 text-sm font-semibold text-muted">화면 디자인</h2>
          <div className="rounded-2xl border border-line bg-surface p-4">
            <DesignPicker current={parseDesign(store.get(DESIGN_COOKIE)?.value)} />
          </div>
        </section>
        <section>
          <h2 className="mb-2 px-1 text-sm font-semibold text-muted">시간 입력 방식</h2>
          <div className="rounded-2xl border border-line bg-surface p-4">
            <TimeInputPicker current={parseTimeInput(store.get(TIME_INPUT_COOKIE)?.value)} />
          </div>
        </section>
      </div>
    </>
  );
}
