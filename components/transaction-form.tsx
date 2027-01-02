"use client";

import { useActionState, useEffect, useState } from "react";
import { suggestForMemo, usualMemo } from "@/lib/categorize/memo";
import { evaluate, formatExpression, pressKey, type CalcKey } from "@/lib/calc";
import { formatWon, nowTime, todayIso } from "./format";
import { TimePicker } from "./time-picker";
import { RemainingFields } from "./remaining-fields";
import { MAX_INSTALLMENT_MONTHS } from "@/lib/recurring/remaining";
import type { TimeInput } from "@/lib/time-input";

export type CategoryOption = { id: string; name: string; type: "income" | "expense" };
export type PaymentOption = { id: string; name: string; kind: "card" | "account" | "cash" };

export type TransactionFormValues = {
  type: "income" | "expense" | "transfer";
  amount: number;
  occurredOn: string;
  /** "HH:mm". 모르면 null */
  occurredTime: string | null;
  categoryId: string | null;
  paymentMethodId: string | null;
  /** 무엇에 썼는지 (가스비) */
  title: string;
  /** 어디에 썼는지, 자세한 내용 (코원에너지서비스) */
  memo: string;
};

/** go: 저장 후 이동할 주소. 같은 화면(주소 뒤 ?만 다름)으로의 서버 redirect는 가끔 멈춰서, 이때는 페이지를 새로 연다 */
export type FormState = { error?: string; go?: string } | undefined;

type Props = {
  categories: CategoryOption[];
  paymentMethods?: PaymentOption[];
  initial?: Partial<TransactionFormValues>;
  submitLabel?: string;
  /** 서버 액션. 성공하면 redirect하고, 실패하면 { error }를 돌려준다 */
  action: (state: FormState, formData: FormData) => Promise<FormState>;
  /** 이 폼에 같이 렌더링할 숨은 필드 (예: importId) */
  hidden?: Record<string, string>;
  /** 새로 입력할 때만: 일시불 / 할부 / 반복 고르기 */
  allowPlans?: boolean;
  /** 시간 칸을 보일지 */
  allowTime?: boolean;
  timeMode?: TimeInput;
  /** 오늘 내역이면 지금 시간을 미리 넣는다 */
  fillTime?: boolean;
  /** 지출내역·메모별로 전에 고른 카테고리 (memoHistory 의 결과) */
  memoCategories?: Record<string, string>;
  /** 전에 쓴 지출내역과 같이 적던 메모 (titleHistory 의 결과) */
  titles?: { titles: string[]; memos: Record<string, string> };
};

type Plan = "once" | "installment" | "repeat";
const INSTALLMENT_MONTHS = [2, 3, 4, 5, 6, 10, 12, 18, 24, 36];
const FREQUENCIES = [
  { value: "weekly", label: "매주" },
  { value: "monthly", label: "매달" },
  { value: "yearly", label: "매년" },
] as const;

const TYPES = [
  { value: "expense", label: "지출" },
  { value: "income", label: "수입" },
  { value: "transfer", label: "이체" },
] as const;

/** 숫자판. 오른쪽 기호 줄은 계산기를 켰을 때만 보인다 */
const KEYS: { key: CalcKey; text: string; label?: string }[] = [
  ...(["1", "2", "3"] as const).map((key) => ({ key, text: key })),
  { key: "/", text: "÷", label: "나누기" },
  ...(["4", "5", "6"] as const).map((key) => ({ key, text: key })),
  { key: "*", text: "×", label: "곱하기" },
  ...(["7", "8", "9"] as const).map((key) => ({ key, text: key })),
  { key: "-", text: "−", label: "빼기" },
  { key: "00", text: "00" },
  { key: "0", text: "0" },
  { key: "del", text: "⌫", label: "지우기" },
  { key: "+", text: "+", label: "더하기" },
];
const FIELD = "h-9 bg-transparent text-right";
// 오른쪽 정렬이라 커서가 예시 글자 뒤에 선다. 누르면 예시를 감추고, 크롬이 붙이는 추천 목록 화살표도 없앤다 (추천은 그대로 뜬다)
const TEXT_FIELD = "h-9 w-full min-w-0 bg-transparent text-right outline-none placeholder:text-muted/60 focus:placeholder:text-transparent [&::-webkit-calendar-picker-indicator]:hidden!";

export function TransactionForm({ categories, paymentMethods = [], initial, submitLabel = "저장", action, hidden, allowPlans = false, allowTime = false, timeMode = "digits", fillTime = false, memoCategories, titles }: Props) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const [type, setType] = useState<TransactionFormValues["type"]>(initial?.type ?? "expense");
  // "12000+3500" 같은 식. 금액은 늘 계산한 결과다
  const [expr, setExpr] = useState(initial?.amount ? String(initial.amount) : "");
  const amount = evaluate(expr);
  const formula = formatExpression(expr);
  const [calculator, setCalculator] = useState(false);
  function toggleCalculator() {
    // 끄면 계산한 금액만 남긴다
    if (calculator) setExpr(amount ? String(amount) : "");
    setCalculator(!calculator);
  }
  const [categoryId, setCategoryId] = useState<string | null>(initial?.categoryId ?? null);
  const [title, setTitle] = useState(initial?.title ?? "");
  const [memo, setMemo] = useState(initial?.memo ?? "");
  // 직접 쓴 메모는 바꾸지 않는다
  const [memoTouched, setMemoTouched] = useState(Boolean(initial?.memo));
  // 고른 카테고리를 다시 눌러 끄면 추천도 쓰지 않는다
  const [declined, setDeclined] = useState(false);
  const suggested = categoryId || declined ? null : (suggestForMemo(title, type, categories, memoCategories) ?? suggestForMemo(memo, type, categories, memoCategories));
  const [paymentMethodId, setPaymentMethodId] = useState<string | null>(initial?.paymentMethodId ?? null);

  const [occurredOn, setOccurredOn] = useState(initial?.occurredOn ?? todayIso());
  const [time, setTime] = useState(initial?.occurredTime ?? "");
  const [timeTouched, setTimeTouched] = useState(false);
  // 서버와 시계가 달라 화면이 어긋나지 않게 화면이 뜬 뒤에 넣는다. 직접 고른 시간은 바꾸지 않는다
  useEffect(() => {
    if (fillTime && !timeTouched) setTime(occurredOn === todayIso() ? nowTime() : "");
  }, [fillTime, timeTouched, occurredOn]);
  const pickTime = (value: string) => {
    setTime(value);
    setTimeTouched(true);
  };

  const [plan, setPlan] = useState<Plan>("once");
  // 목록에 없는 개월은 직접 적는다
  const [monthsText, setMonthsText] = useState("3");
  const [customMonths, setCustomMonths] = useState(false);
  const months = Number(monthsText) || 0;
  const [frequency, setFrequency] = useState("monthly");
  const [endMode, setEndMode] = useState<"none" | "date" | "count" | "paid" | "balance">("none");
  const effectivePlan: Plan = plan === "installment" && type !== "expense" ? "once" : plan;
  const perMonth = months ? Math.floor(amount / months) : 0;
  const firstMonth = perMonth + (amount - perMonth * months);

  const visibleCategories = type === "transfer" ? [] : categories.filter((c) => c.type === type);

  // 아래 여백: 본문 여백(pb-28)에서 하단 메뉴와 안전 영역(아이폰 홈 막대) 높이만 남긴다.
  // 안전 영역을 빼면 끝까지 내려도 숫자판이 마지막 칸을 덮는다. 9.5rem 은 위쪽 제목과 하단 메뉴 자리
  return (
    <form
      action={formAction}
      className="mb-[calc(env(safe-area-inset-bottom)-3rem)] flex min-h-[calc(100dvh-9.5rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))] flex-col gap-2"
    >
      {hidden && Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <input type="hidden" name="type" value={type} />
      <input type="hidden" name="amount" value={amount} />
      <input type="hidden" name="categoryId" value={categoryId ?? suggested?.id ?? ""} />
      <input type="hidden" name="paymentMethodId" value={paymentMethodId ?? ""} />
      <input type="hidden" name="plan" value={effectivePlan} />

      <div role="radiogroup" aria-label="거래 종류" className="grid grid-cols-3 rounded-xl bg-surface-2 p-1">
        {TYPES.map((t) => (
          <button
            key={t.value}
            type="button"
            role="radio"
            aria-checked={type === t.value}
            onClick={() => {
              setType(t.value);
              setCategoryId(null);
              setDeclined(false);
            }}
            className={`rounded-lg py-1.5 text-sm font-semibold ${type === t.value ? "bg-surface shadow-sm" : "text-muted"}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="flex items-center justify-end gap-3">
        <button
          type="button"
          aria-label="계산기"
          aria-pressed={calculator}
          onClick={toggleCalculator}
          className={`mr-auto grid size-10 shrink-0 place-items-center rounded-xl border ${calculator ? "border-accent bg-accent text-accent-ink" : "border-line bg-surface text-muted"}`}
        >
          <svg aria-hidden width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <rect x="5" y="3" width="14" height="18" rx="2" />
            <path d="M8.5 7.5h7M8.5 12h.01M12 12h.01M15.5 12h.01M8.5 16.5h.01M12 16.5h.01M15.5 16.5h.01" />
          </svg>
        </button>
        {/* 식이 길면 방금 누른 뒤쪽이 보이게 왼쪽을 자른다 */}
        {formula && (
          <span aria-label="계산식" className="tabular flex min-w-0 flex-1 justify-end overflow-hidden text-sm whitespace-nowrap text-muted">
            <span>{formula} =</span>
          </span>
        )}
        <output
          aria-live="polite"
          className={`tabular block shrink-0 text-right text-4xl font-bold ${amount === 0 ? "text-muted" : type === "income" ? "text-income" : ""}`}
        >
          {formatWon(amount)}
        </output>
      </div>

      {visibleCategories.length > 0 && (
        <div role="group" aria-label="카테고리" className="flex flex-wrap gap-1.5">
          {visibleCategories.map((c) => (
            <button
              key={c.id}
              type="button"
              aria-pressed={categoryId === c.id}
              onClick={() => {
                setCategoryId(categoryId === c.id ? null : c.id);
                setDeclined(categoryId === c.id);
              }}
              className={`h-[2.125rem] rounded-full border px-3.5 text-sm ${categoryId === c.id ? "border-accent bg-accent text-accent-ink" : suggested?.id === c.id ? "border-accent bg-surface text-accent" : "border-line bg-surface"}`}
            >
              {c.name}
            </button>
          ))}
        </div>
      )}

      {allowPlans && (
        <div role="radiogroup" aria-label="결제 방식" className="grid grid-cols-3 rounded-xl bg-surface-2 p-1 text-sm">
          {(
            [
              ["once", type === "expense" ? "일시불" : "한 번"],
              ["installment", "할부"],
              ["repeat", "반복"],
            ] as const
          )
            .filter(([value]) => value !== "installment" || type === "expense")
            .map(([value, label]) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={effectivePlan === value}
                onClick={() => setPlan(value)}
                className={`rounded-lg py-1.5 font-semibold ${effectivePlan === value ? "bg-surface shadow-sm" : "text-muted"}`}
              >
                {label}
              </button>
            ))}
        </div>
      )}

      <div className="divide-y divide-line rounded-2xl border border-line bg-surface px-4 text-sm has-[#memo:focus]:border-accent has-[#title:focus]:border-accent">
        <Field id="title" label={type === "income" ? "수입내역" : type === "transfer" ? "이체내역" : "지출내역"}>
          <input
            id="title"
            name="title"
            list="title-history"
            autoComplete="off"
            maxLength={200}
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              setDeclined(false);
              if (!memoTouched) setMemo(usualMemo(e.target.value, titles?.memos));
            }}
            placeholder="예: 가스비"
            className={TEXT_FIELD}
          />
          <datalist id="title-history">
            {titles?.titles.map((t) => (
              <option key={t} value={t} />
            ))}
          </datalist>
          <span role="status" className="shrink-0 empty:hidden">
            {suggested && (
              <button
                type="button"
                aria-label={`추천 ${suggested.name} 선택`}
                onClick={() => setCategoryId(suggested.id)}
                className="h-8 rounded-full border border-accent px-3 font-semibold text-accent"
              >
                추천 {suggested.name}
              </button>
            )}
          </span>
        </Field>
        <Field id="memo" label="메모">
          <input
            id="memo"
            name="memo"
            maxLength={200}
            value={memo}
            onChange={(e) => {
              setMemo(e.target.value);
              setMemoTouched(true);
              setDeclined(false);
            }}
            placeholder="가게 이름, 자세한 내용"
            className={TEXT_FIELD}
          />
        </Field>
        {effectivePlan === "installment" && (
          <Field id="months" label="할부 개월">
            {amount > 0 && months >= 2 && months <= MAX_INSTALLMENT_MONTHS && (
              <span className="tabular text-xs text-muted">
                매달 {formatWon(perMonth)}
                {firstMonth !== perMonth ? ` (첫 달 ${formatWon(firstMonth)})` : ""}
              </span>
            )}
            {customMonths && (
              <input
                name="months"
                inputMode="numeric"
                required
                autoFocus
                aria-label="개월 수 직접 입력"
                placeholder={`2~${MAX_INSTALLMENT_MONTHS}`}
                value={monthsText}
                onChange={(e) => setMonthsText(e.target.value.replace(/\D/g, "").slice(0, 3))}
                className="tabular h-8 w-16 rounded-lg border border-line bg-surface px-2 text-right outline-none focus:border-accent"
              />
            )}
            <select
              id="months"
              name={customMonths ? undefined : "months"}
              value={customMonths ? "custom" : monthsText}
              onChange={(e) => {
                const custom = e.target.value === "custom";
                setCustomMonths(custom);
                setMonthsText(custom ? "" : e.target.value);
              }}
              className={FIELD}
            >
              {INSTALLMENT_MONTHS.map((m) => (
                <option key={m} value={m}>
                  {m}개월
                </option>
              ))}
              <option value="custom">직접 입력</option>
            </select>
          </Field>
        )}
        {effectivePlan === "repeat" && (
          <>
            <Field id="frequency" label="반복">
              <select
                id="frequency"
                name="frequency"
                value={frequency}
                onChange={(e) => {
                  setFrequency(e.target.value);
                  // 낸 횟수와 남은 금액으로 계산하는 것은 매달일 때만 쓴다
                  if (e.target.value !== "monthly" && (endMode === "paid" || endMode === "balance")) setEndMode("none");
                }}
                className={FIELD}
              >
                {FREQUENCIES.map((f) => (
                  <option key={f.value} value={f.value}>
                    {f.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field id="endMode" label="끝">
              <select id="endMode" name="endMode" value={endMode} onChange={(e) => setEndMode(e.target.value as typeof endMode)} className={FIELD}>
                <option value="none">계속</option>
                <option value="date">날짜까지</option>
                <option value="count">횟수만큼</option>
                {frequency === "monthly" && <option value="paid">낸 횟수로 계산</option>}
                {frequency === "monthly" && <option value="balance">남은 금액으로 계산</option>}
              </select>
            </Field>
            {(endMode === "paid" || endMode === "balance") && (
              <div className="py-3">
                <RemainingFields key={endMode} mode={endMode} startDate={occurredOn || todayIso()} amount={amount} />
              </div>
            )}
            {endMode === "date" && (
              <Field id="endDate" label="끝나는 날">
                <input id="endDate" name="endDate" type="date" required className={FIELD} />
              </Field>
            )}
            {endMode === "count" && (
              <Field id="maxCount" label="횟수">
                <input id="maxCount" name="maxCount" type="number" inputMode="numeric" min={1} max={600} required defaultValue={12} className={FIELD} />
              </Field>
            )}
            <Field id="aheadMonths" label="미리 등록">
              <select id="aheadMonths" name="aheadMonths" defaultValue={3} className={FIELD}>
                <option value={0}>안 함 (그날 등록)</option>
                {[1, 2, 3, 6, 12].map((m) => (
                  <option key={m} value={m}>
                    {m}개월 치
                  </option>
                ))}
              </select>
            </Field>
            <Field id="shiftHolidays" label="쉬는 날이면 다음 평일로">
              <input id="shiftHolidays" name="shiftHolidays" type="checkbox" className="size-5 accent-[var(--accent)]" />
            </Field>
          </>
        )}
        <Field id="occurredOn" label={effectivePlan === "installment" ? "첫 결제일" : effectivePlan === "repeat" ? "시작일" : "날짜"}>
          {effectivePlan === "once" &&
            (
              [
                ["어제", previousDay(todayIso())],
                ["오늘", todayIso()],
              ] as const
            ).map(([label, day]) => (
              <button
                key={label}
                type="button"
                aria-pressed={occurredOn === day}
                onClick={() => setOccurredOn(day)}
                className={`h-8 rounded-full border px-3 ${occurredOn === day ? "border-accent font-semibold text-accent" : "border-line text-muted"}`}
              >
                {label}
              </button>
            ))}
          <input id="occurredOn" name="occurredOn" type="date" required value={occurredOn} onChange={(e) => setOccurredOn(e.target.value)} className={FIELD} />
        </Field>
        {allowTime && effectivePlan === "once" && (
          <TimePicker mode={timeMode} value={time} onChange={pickTime} />
        )}
        {paymentMethods.length > 0 && (
          <Field id="paymentMethod" label="결제수단">
            <select id="paymentMethod" value={paymentMethodId ?? ""} onChange={(e) => setPaymentMethodId(e.target.value || null)} className={FIELD}>
              <option value="">선택 안 함</option>
              {paymentMethods.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </Field>
        )}
      </div>

      {/* 할부·반복처럼 입력칸이 늘어나도 숫자판과 저장 버튼은 항상 하단 메뉴 위에 보인다 */}
      <div className="sticky bottom-[calc(3.625rem+env(safe-area-inset-bottom))] z-10 mt-auto space-y-2 bg-bg pt-1 pb-2">
        {state?.error && (
          <p role="alert" className="text-sm text-expense">
            {state.error}
          </p>
        )}
        <div className={`grid gap-1 ${calculator ? "grid-cols-[1fr_1fr_1fr_0.8fr]" : "grid-cols-3"}`}>
          {KEYS.filter(({ key }) => calculator || !"+-*/".includes(key)).map(({ key, text, label }) => (
            <button
              key={key}
              type="button"
              onClick={() => setExpr((prev) => pressKey(prev, key))}
              aria-label={label ?? text}
              className={`tabular h-[clamp(2.5rem,5dvh,3.5rem)] rounded-xl border border-line text-xl font-semibold active:bg-surface-2 ${"+-*/".includes(key) ? "bg-surface-2 text-accent" : "bg-surface"}`}
            >
              {text}
            </button>
          ))}
        </div>
        <button
          type="submit"
          disabled={pending || amount <= 0}
          className="h-12 w-full rounded-xl bg-accent text-lg font-bold text-accent-ink disabled:opacity-40"
        >
          {pending ? "저장 중…" : submitLabel}
        </button>
      </div>
    </form>
  );
}

function Field({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-10 items-center justify-end gap-2">
      <label htmlFor={id} className="mr-auto shrink-0 py-2 text-muted">
        {label}
      </label>
      {children}
    </div>
  );
}

function previousDay(isoDate: string): string {
  const day = new Date(`${isoDate}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() - 1);
  return day.toISOString().slice(0, 10);
}
