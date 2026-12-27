import { dayLabel, formatSigned, formatWon } from "@/components/format";
import type { IgnoredImport } from "@/lib/db/queries";
import { restoreImportAction } from "../actions";

export function IgnoredImports({ items, loadFailed }: { items: IgnoredImport[]; loadFailed: boolean }) {
  if (!items.length && !loadFailed) return null;

  return (
    <details className="mt-4 rounded-2xl border border-line bg-surface px-4 text-sm">
      <summary className="cursor-pointer py-3 font-semibold">
        {loadFailed ? "최근 무시한 알림" : `최근 무시한 알림 ${items.length}개`}
      </summary>
      {loadFailed ? (
        <p role="alert" className="pb-3 text-expense">무시한 알림을 불러오지 못했어요.</p>
      ) : (
        <ul className="divide-y divide-line border-t border-line">
          {items.map((item) => (
            <li key={item.id} className="flex items-center gap-3 py-2">
              <div className="min-w-0 flex-1">
                <p id={`ignored-${item.id}`} className="truncate font-semibold">{item.merchant || "알 수 없는 내역"}</p>
                <p className="text-xs text-muted">
                  {item.occurred_on ? dayLabel(item.occurred_on, true) : "날짜 미확인"} ·{" "}
                  {item.amount == null ? "금액 미확인" : item.type ? formatSigned(Number(item.amount), item.type) : formatWon(Number(item.amount))}
                </p>
                <p className="truncate text-xs text-muted">{item.raw_text?.slice(0, 100)}</p>
              </div>
              <form action={restoreImportAction} className="shrink-0">
                <input type="hidden" name="importId" value={item.id} />
                <button type="submit" aria-describedby={`ignored-${item.id}`} className="min-h-11 px-2 font-semibold text-accent">복구</button>
              </form>
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}
