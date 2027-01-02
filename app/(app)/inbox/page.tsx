import { entryParts } from "@/lib/report/memo-parts";
import { PageHeader } from "@/components/page-header";
import { RuleSuggestion } from "@/components/rule-suggestion";
import Link from "next/link";
import { estimateWon, foreignAmount, foreignLabel } from "@/lib/import/foreign";
import { importTime, readPending } from "@/lib/import/parse";
import { getAppContext, memberName } from "@/app/_lib/context";
import { listCategories, listPaymentMethods, listCancelable, listIgnoredImports, listNotices, listPendingImports } from "@/lib/db/queries";
import type { ImportItem } from "@/lib/db/types";
import { cancelCandidates, isCancellation } from "@/lib/import/cancel";
import { dayLabel, formatSigned, formatWon, todayIso } from "@/components/format";
import { blockValue } from "@/lib/import/block";
import { blockImportAction, cancelPaymentAction, ignoreImportAction, mergeImportAction, quickAcceptImportAction, returnImportAction, shareImportAction } from "../actions";
import { IgnoredImports } from "./ignored";
import { Notices } from "./notices";

export const metadata = { title: "확인 대기 · 우리집 가계부" };

const SOURCE_LABEL: Record<string, string> = { sms: "문자", notification: "앱 알림", csv: "파일", manual: "직접" };

const ERRORS: Record<string, string> = {
  share: "부탁 상태를 바꾸지 못했어요. 이미 처리된 내역인지 확인해주세요.",
  accept: "등록하지 못했어요. 이미 처리됐거나 금액·날짜를 읽지 못한 내역이면 ‘수정 후 등록’을 써주세요.",
  ignore: "무시 처리하지 못했어요. 다시 시도해주세요.",
  restore: "되돌리지 못했어요. 이미 되돌렸거나 30일이 지난 알림일 수 있어요.",
  block: "앞으로도 무시하도록 정하지 못했어요. 다시 시도해주세요.",
  cancel: "취소 처리하지 못했어요. 원래 내역이 바뀌었거나 이미 지워졌을 수 있어요.",
  merge: "합치지 못했어요. 대상 거래가 지워졌거나 이미 다른 내역과 합쳐졌을 수 있어요.",
};
const DONE: Record<string, string> = {
  blocked: "앞으로 이런 알림은 확인 대기에 넣지 않아요. 설정 → 자동 가져오기에서 풀 수 있어요.",
  restored: "확인 대기로 되돌렸어요.",
  restoredBlocked: "확인 대기로 되돌렸어요. ‘앞으로도 무시’는 그대로라서 새 알림은 계속 무시해요. 설정 → 자동 가져오기에서 풀 수 있어요.",
  shared: "함께 쓰는 사람에게 등록을 부탁했어요.",
  unshared: "이제 이 내역은 나만 볼 수 있어요.",
  returned: "내역을 돌려줬어요. 이제 상대만 볼 수 있어요.",
  cancel: "원래 지출을 휴지통으로 옮겼어요. 30일 안에 복구할 수 있어요.",
  cancelPending: "결제 알림과 취소 알림을 함께 정리했어요.",
  merge: "기존 거래와 합쳤어요.",
  rule: "규칙을 만들었어요. 다음부터 같은 내역은 자동으로 분류돼요.",
};

export default async function InboxPage({ searchParams }: { searchParams: Promise<{ error?: string; done?: string; suggest?: string; cat?: string; tab?: string }> }) {
  const { error, done, suggest, cat, tab } = await searchParams;
  const { db, ledger, user, members } = await getAppContext();
  if (tab === "notices") {
    const notices = await listNotices(db, ledger.id, user.id);
    return (
      <div className="space-y-4">
        <div>
          <PageHeader title="알림" back="/" />
          <Tabs notices />
        </div>
        <Notices items={notices} />
        <p className="px-1 text-xs text-muted">앱으로 온 알림을 30일 동안 보여 줘요.</p>
      </div>
    );
  }
  const [{ data }, { data: categories }, { data: methods }, ignored] = await Promise.all([
    listPendingImports(db, ledger.id),
    listCategories(db, ledger.id),
    listPaymentMethods(db, ledger.id),
    listIgnoredImports(db, ledger.id, user.id),
  ]);
  const pending = (data ?? []) as ImportItem[];
  const mine = pending.filter((item) => item.owner_id === user.id);
  const received = pending.filter((item) => item.owner_id !== user.id && item.shared_at);
  const items = [...received, ...mine.filter((item) => !item.shared_at || item.auto_shared), ...mine.filter((item) => item.shared_at && !item.auto_shared)];
  const others = members.filter((member) => member.userId !== user.id);
  const recipient = others.length === 1 ? `${others[0].name}님` : "함께 쓰는 사람";
  const categoryName = new Map((categories ?? []).map((c) => [c.id, c.name]));
  const methodName = new Map((methods ?? []).map((m) => [m.id, m.name]));

  // 취소 알림마다 석 달 안의 원래 결제를 찾는다. 아직 등록하지 않은 알림도 본다
  const cancels = mine.filter((i) => isCancellation(i.raw_text) && i.amount != null);
  const waiting = mine.filter((i) => i.type === "expense" && i.amount != null && !isCancellation(i.raw_text)).map((i) => ({ ...i, amount: Number(i.amount) }));
  const since = new Date(Date.now() - 90 * 86_400_000).toISOString().slice(0, 10);
  const { data: paid } = cancels.length ? await listCancelable(db, ledger.id, [...new Set(cancels.map((i) => Number(i.amount)))], since, todayIso()) : { data: [] };
  const originals = new Map<string, Original[]>(
    cancels.map((item) => {
      const cancel = { amount: Number(item.amount), merchant: item.merchant, payment_method_id: item.payment_method_id, occurred_on: item.occurred_on };
      return [
        item.id,
        [
          ...cancelCandidates(cancel, waiting).map((i) => ({ id: i.id, pending: true, date: i.occurred_on, name: i.merchant, amount: i.amount })),
          ...cancelCandidates(cancel, paid ?? []).map((t) => ({ id: t.id as string, pending: false, date: t.occurred_on as string, name: entryParts(t).title, amount: Number(t.amount) })),
        ],
      ];
    }),
  );

  // 해외 결제는 원화 금액을 모르니 그날 환율로 어림해 보여 준다
  const foreign = new Map(
    await Promise.all(
      items
        .filter((i) => i.amount == null)
        .map(async (i) => {
          const paid = foreignAmount(i.raw_text);
          return [i.id, paid && { label: foreignLabel(paid), won: await estimateWon(paid, readPending(i).day ?? todayIso()) }] as const;
        }),
    ),
  );

  return (
    <div className="space-y-4">
      {suggest && cat && (categories ?? []).some((c) => c.id === cat) && (
        <RuleSuggestion keyword={suggest.slice(0, 40)} categoryId={cat} categoryName={(categories ?? []).find((c) => c.id === cat)!.name} />
      )}
      <div>
        <PageHeader title="알림" back="/" />
        <Tabs />
        <p className="mt-3 px-1 text-sm text-muted">내 입출금 알림과 함께 쓰는 사람이 공유한 내역이에요. 내 알림은 부탁하거나 함께 보기로 한 카드만 상대에게 보여요.</p>
      </div>

      {error && ERRORS[error] && (
        <p role="alert" className="rounded-2xl border border-line bg-surface p-3 text-sm text-expense">
          {ERRORS[error]}
        </p>
      )}
      {done && DONE[done] && (
        <p role="status" className="rounded-2xl border border-line bg-surface p-3 text-sm text-income">
          {DONE[done]}
        </p>
      )}

      {items.length === 0 ? (
        <div className="rounded-2xl border border-line bg-surface p-8 text-center text-sm text-muted">
          <p>확인할 내역이 없어요.</p>
          <Link href="/settings/import" className="mt-2 inline-block text-accent">
            자동 가져오기 설정
          </Link>
        </div>
      ) : (
        <ul className="space-y-3">
          {items.map((item) => (
            <InboxCard
              key={item.id}
              item={item}
              sender={item.owner_id === user.id ? null : memberName(members, item.owner_id, user.id)}
              recipient={recipient}
              hasPartner={others.length > 0}
              originals={originals.get(item.id)}
              foreign={foreign.get(item.id)}
              categoryName={item.category_id ? categoryName.get(item.category_id) : undefined}
              methodName={item.payment_method_id ? methodName.get(item.payment_method_id) : undefined}
            />
          ))}
        </ul>
      )}

      <IgnoredImports items={ignored.data ?? []} loadFailed={Boolean(ignored.error)} />
    </div>
  );
}

/** 취소 알림이 가리키는 원래 결제. pending 이면 아직 등록하지 않은 알림 */
type Original = { id: string; pending: boolean; date: string | null; name: string | null; amount: number };

function InboxCard({ item, sender, recipient, hasPartner, originals = [], foreign, categoryName, methodName }: { item: ImportItem; sender: string | null; recipient: string; hasPartner: boolean; originals?: Original[]; foreign?: { label: string; won: number | null } | null; categoryName?: string; methodName?: string }) {
  const ready = item.amount != null && item.type != null && item.occurred_on != null;
  const isCancel = isCancellation(item.raw_text);
  const { merchant, day } = readPending(item);
  const dup = item.duplicate;
  const tags = [item.type === "transfer" ? "이체" : categoryName, methodName].filter(Boolean);

  return (
    <li className="rounded-2xl border border-line bg-surface p-4">
      {item.shared_at && (
        <p className="mb-2 text-sm font-semibold text-accent">{item.auto_shared ? (sender ? `${sender}님 카드 알림이에요` : `${recipient}과 함께 보는 카드예요`) : sender ? `${sender}님이 부탁했어요` : `${recipient}에게 부탁했어요`}</p>
      )}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-semibold">{merchant || "알 수 없는 내역"}</p>
          <p className="text-xs text-muted">
            {[day ? dayLabel(day) : "날짜 미확인", importTime(item.raw_text, item.received_at, day)].filter(Boolean).join(" ")} · {SOURCE_LABEL[item.source] ?? item.source}
          </p>
        </div>
        <p className={`tabular shrink-0 font-bold ${item.type === "income" ? "text-income" : item.type === "transfer" ? "text-muted" : ""}`}>
          {foreign ? foreign.label : item.amount == null ? "금액 미확인" : item.type ? formatSigned(Number(item.amount), item.type) : isCancel ? `취소 ${formatWon(Number(item.amount))}` : "금액 미확인"}
        </p>
      </div>

      {tags.length > 0 && (
        <p className="mt-2 flex flex-wrap gap-1.5 text-xs">
          {tags.map((t) => (
            <span key={t} className="rounded-full bg-surface-2 px-2 py-0.5">
              {t}
            </span>
          ))}
          {item.rule_id && <span className="rounded-full bg-surface-2 px-2 py-0.5 text-muted">규칙 적용</span>}
        </p>
      )}

      {foreign && !isCancel && (
        <p className="tabular mt-2 text-xs text-muted">
          {foreign.won ? `그날 환율로 약 ${formatWon(foreign.won)}이에요. ‘수정 후 등록’을 누르면 이 금액이 들어가 있어요.` : "해외 결제예요. ‘수정 후 등록’에서 원화 금액을 넣어주세요."}
        </p>
      )}
      {item.type === "transfer" && (
        <p className="mt-2 text-xs text-muted">카드대금·계좌 이동으로 보여서 지출 합계와 예산에서 빠져요.</p>
      )}
      {isCancel && originals.length === 0 && (
        <p className="mt-2 rounded-lg bg-surface-2 px-2.5 py-1.5 text-xs text-warn">
          결제 취소 알림이에요. 금액이 같은 원래 결제를 찾지 못했어요. 일부만 취소됐다면 원래 내역의 금액을 고친 뒤 무시를 눌러주세요.
        </p>
      )}
      {originals.length > 0 && (
        <div className="mt-3 rounded-xl border border-warn/50 p-3 text-sm">
          <p className="font-semibold">이 결제가 취소됐나요?</p>
          <ul className="divide-y divide-line">
            {originals.map((o) => (
              <li key={o.id} className="flex items-center justify-between gap-2 py-2 last:pb-0">
                <span className="min-w-0">
                  <span className="block truncate">{o.name || "이름 없음"}</span>
                  <span className="tabular block text-xs text-muted">
                    {o.date ? dayLabel(o.date, true) : "날짜 미확인"} · {formatWon(o.amount)}
                    {o.pending ? " · 확인 대기 중" : ""}
                  </span>
                </span>
                <form action={cancelPaymentAction} className="shrink-0">
                  <input type="hidden" name="importId" value={item.id} />
                  <input type="hidden" name={o.pending ? "originalId" : "transactionId"} value={o.id} />
                  <button type="submit" className="h-10 rounded-xl bg-accent px-3 font-semibold text-accent-ink">
                    {o.pending ? "둘 다 무시" : "지출 지우기"}
                  </button>
                </form>
              </li>
            ))}
          </ul>
        </div>
      )}

      {dup && (
        <div className="mt-3 rounded-xl border border-warn/50 p-3 text-sm">
          <p className="font-semibold">이미 입력한 내역과 같아 보여요</p>
          <p className="tabular mt-0.5 text-xs text-muted">
            {dayLabel(dup.occurred_on)} · {entryParts(dup).title || "이름 없음"} · {formatWon(Number(dup.amount))}
          </p>
          {dup.recurring_item_id && day && day !== dup.occurred_on && (
            <p className="mt-0.5 text-xs text-muted">미리 등록한 반복 결제예요. 합치면 날짜가 {dayLabel(day)}로 바뀌어요.</p>
          )}
          <form action={mergeImportAction} className="mt-2">
            <input type="hidden" name="importId" value={item.id} />
            <input type="hidden" name="transactionId" value={dup.id} />
            <button type="submit" className="h-10 w-full rounded-xl bg-accent font-semibold text-accent-ink">
              합치기 (새로 만들지 않음)
            </button>
          </form>
        </div>
      )}

      <details className="mt-2">
        <summary className="cursor-pointer text-xs text-muted">원문 보기</summary>
        <p className="mt-1.5 rounded-lg bg-surface-2 p-2.5 text-xs break-all whitespace-pre-wrap text-muted">{item.raw_text}</p>
      </details>

      <div className="mt-3 grid grid-cols-3 gap-2 text-sm font-semibold">
        <form action={sender ? returnImportAction : ignoreImportAction}>
          <input type="hidden" name="importId" value={item.id} />
          <button type="submit" className="h-10 w-full rounded-xl bg-surface-2 text-muted">
            {sender ? "돌려주기" : "무시"}
          </button>
        </form>
        <Link href={`/inbox/${item.id}`} className="grid h-10 place-items-center rounded-xl border border-line">
          수정 후 등록
        </Link>
        <form action={quickAcceptImportAction}>
          <input type="hidden" name="importId" value={item.id} />
          <button
            type="submit"
            disabled={!ready}
            title={ready ? undefined : "금액이나 날짜를 읽지 못했어요. 수정 후 등록해주세요"}
            className={`h-10 w-full rounded-xl disabled:opacity-40 ${dup ? "border border-line" : "bg-accent text-accent-ink"}`}
          >
            {dup ? "따로 등록" : "등록"}
          </button>
        </form>
      </div>

      {!sender && !isCancel && (
        <details className="mt-2">
          <summary className="min-h-10 cursor-pointer content-center text-sm text-muted">앞으로도 무시하기</summary>
          <div className="mt-1 grid gap-2 text-sm font-semibold">
            {blockValue("sender", item.raw_text) && (
              <form action={blockImportAction}>
                <input type="hidden" name="importId" value={item.id} />
                <input type="hidden" name="kind" value="sender" />
                <button type="submit" className="min-h-10 w-full rounded-xl bg-surface-2 px-3 py-2 text-left">
                  ‘{blockValue("sender", item.raw_text)}’에서 온 알림 전부
                </button>
              </form>
            )}
            <form action={blockImportAction}>
              <input type="hidden" name="importId" value={item.id} />
              <input type="hidden" name="kind" value="shape" />
              <button type="submit" className="min-h-10 w-full rounded-xl bg-surface-2 px-3 py-2 text-left">
                숫자만 다르고 문장이 같은 알림만
              </button>
            </form>
          </div>
        </details>
      )}
      {!sender && (item.shared_at || (hasPartner && !isCancel)) && (
        <form action={item.shared_at ? returnImportAction : shareImportAction} className="mt-3 border-t border-line pt-2">
          <input type="hidden" name="importId" value={item.id} />
          {!item.shared_at && <p id={`share-hint-${item.id}`} className="text-xs text-muted">부탁하면 알림 원문도 상대에게 보여요.</p>}
          <button type="submit" aria-describedby={item.shared_at ? undefined : `share-hint-${item.id}`} className="min-h-10 text-sm font-semibold text-accent">
            {item.auto_shared ? "나만 보기" : item.shared_at ? "부탁 취소" : `${recipient}에게 부탁`}
          </button>
        </form>
      )}
      {item.merchant && !item.rule_id && (
        <Link
          href={`/settings/rules/new?keyword=${encodeURIComponent(item.merchant)}&back=/inbox`}
          className="mt-2 block text-center text-xs text-accent"
        >
          ‘{item.merchant}’ 자동 분류 규칙 만들기
        </Link>
      )}
    </li>
  );
}

function Tabs({ notices = false }: { notices?: boolean }) {
  return (
    <nav aria-label="알림 종류" className="flex rounded-full border border-line bg-surface p-0.5 text-center text-sm">
      {[
        { href: "/inbox", label: "확인 대기", current: !notices },
        { href: "/inbox?tab=notices", label: "받은 알림", current: notices },
      ].map((t) => (
        <Link key={t.href} href={t.href} replace aria-current={t.current ? "page" : undefined} className={`flex-1 rounded-full py-2 ${t.current ? "bg-accent font-semibold text-accent-ink" : "text-muted"}`}>
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
