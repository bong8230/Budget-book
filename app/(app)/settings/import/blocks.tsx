import type { ImportBlockRow } from "@/lib/db/queries";
import { unblockImportAction } from "../../actions";

export function ImportBlocks({ items, loadFailed }: { items: ImportBlockRow[]; loadFailed: boolean }) {
  return (
    <section aria-labelledby="import-blocks-title" className="mt-4 rounded-2xl border border-line bg-surface p-4">
      <h2 id="import-blocks-title" className="font-semibold">무시하기로 한 알림</h2>
      {loadFailed ? (
        <p role="alert" className="mt-2 text-sm text-expense">무시 목록을 불러오지 못했어요.</p>
      ) : items.length === 0 ? (
        <p className="mt-2 text-sm text-muted">확인 대기에서 무시할 때 앞으로도 무시를 고르면 여기에 보여요.</p>
      ) : (
        <ul className="mt-2 divide-y divide-line">
          {items.map(({ id, kind, label }) => (
            <li key={id} className="flex items-center gap-3 py-1 text-sm">
              <span id={`block-${id}`} className="min-w-0 flex-1 truncate">
                {kind === "sender" ? `‘${label}’에서 온 알림 전부` : `이런 문장: ${label}`}
              </span>
              <form action={unblockImportAction} className="shrink-0">
                <input type="hidden" name="blockId" value={id} />
                <button type="submit" aria-describedby={`block-${id}`} className="min-h-11 px-2 font-semibold text-accent">풀기</button>
              </form>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
