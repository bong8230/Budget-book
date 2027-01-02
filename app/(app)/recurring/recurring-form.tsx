"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import type { RecurringItem } from "@/lib/db/types";
import type { CategoryOption, PaymentOption } from "@/components/transaction-form";
import { Field, FormError, SubmitButton, inputClass, useGo } from "@/components/form-bits";
import { saveRecurringAction } from "../actions";
import { todayIso } from "@/components/format";
import { recurringProgress } from "@/lib/recurring/remaining";
import { RemainingFields } from "@/components/remaining-fields";

const fmt = new Intl.NumberFormat("ko-KR");

/** initial: 고른 내역으로 미리 채울 값 (새로 추가) */
type Props = { item?: RecurringItem; initial?: Partial<RecurringItem>; categories: CategoryOption[]; paymentMethods: PaymentOption[] };

export function RecurringForm({ item, initial, categories, paymentMethods }: Props) {
  const values = item ?? initial;
  const [state, action] = useActionState(saveRecurringAction, undefined);
  useGo(state);
  const [type, setType] = useState<string>(values?.type ?? "expense");
  const [amount, setAmount] = useState(values?.amount ? fmt.format(Number(values.amount)) : "");
  const progress = item ? recurringProgress(item, todayIso()) : null;
  const [frequency, setFrequency] = useState<string>(values?.frequency ?? "monthly");
  const [startDate, setStartDate] = useState(values?.start_date ?? todayIso());
  const [endMode, setEndMode] = useState(item?.total_count && progress?.total && progress.left > 0 ? "paid" : values?.end_date ? "date" : values?.max_count ? "count" : "none");
  const [auto, setAuto] = useState(item ? item.auto_create : true);
  const visible = type === "transfer" ? [] : categories.filter((c) => c.type === type);

  return (
    <form action={action} className="space-y-3">
      {item && <input type="hidden" name="id" value={item.id} />}
      <Field label="이름" htmlFor="rc-name">
        <input id="rc-name" name="name" required maxLength={40} defaultValue={values?.name} placeholder="예: 월세, 가스비" className={inputClass} />
      </Field>
      <Field label="메모 (선택)" htmlFor="rc-memo">
        <input id="rc-memo" name="memo" maxLength={200} defaultValue={values?.memo} placeholder="예: 코원에너지서비스" className={inputClass} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="금액" htmlFor="rc-amount">
          <input
            id="rc-amount"
            name="amount"
            required
            inputMode="numeric"
            value={amount}
            onChange={(e) => {
              const d = e.target.value.replace(/[^\d]/g, "").slice(0, 10);
              setAmount(d ? fmt.format(Number(d)) : "");
            }}
            className={`${inputClass} tabular text-right`}
          />
        </Field>
        <Field label="주기" htmlFor="rc-frequency">
          <select
            id="rc-frequency"
            name="frequency"
            value={frequency}
            onChange={(e) => {
              setFrequency(e.target.value);
              // 낸 횟수와 남은 금액으로 계산하는 것은 매달일 때만 쓴다
              if (e.target.value !== "monthly" && (endMode === "paid" || endMode === "balance")) setEndMode("none");
            }}
            className={inputClass}
          >
            <option value="weekly">매주</option>
            <option value="monthly">매달</option>
            <option value="yearly">매년</option>
          </select>
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="시작일" htmlFor="rc-start">
          <input id="rc-start" name="startDate" type="date" required value={startDate} onChange={(e) => setStartDate(e.target.value)} className={inputClass} />
        </Field>
        <Field label="끝" htmlFor="rc-end-mode">
          <select id="rc-end-mode" name="endMode" value={endMode} onChange={(e) => setEndMode(e.target.value)} className={inputClass}>
            <option value="none">계속</option>
            <option value="date">날짜까지</option>
            <option value="count">횟수만큼</option>
            {frequency === "monthly" && <option value="paid">낸 횟수로 계산</option>}
            {frequency === "monthly" && <option value="balance">남은 금액으로 계산</option>}
          </select>
        </Field>
      </div>
      {endMode === "date" && (
        <Field label="끝나는 날" htmlFor="rc-end-date">
          <input id="rc-end-date" name="endDate" type="date" required defaultValue={values?.end_date ?? ""} className={inputClass} />
        </Field>
      )}
      {(endMode === "paid" || endMode === "balance") && (
        <RemainingFields
          key={endMode}
          mode={endMode}
          startDate={startDate || todayIso()}
          amount={Number(amount.replaceAll(",", ""))}
          initial={endMode === "paid" && progress?.total ? { total: progress.total, paid: progress.total - progress.left } : undefined}
        />
      )}
      {endMode === "count" && (
        <Field label="횟수" htmlFor="rc-max-count">
          <input id="rc-max-count" name="maxCount" type="number" inputMode="numeric" min={1} max={600} required defaultValue={values?.max_count ?? 12} className={inputClass} />
        </Field>
      )}
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="autoCreate" checked={auto} onChange={(e) => setAuto(e.target.checked)} className="size-4 accent-[var(--accent)]" />
        내역에 자동으로 등록
      </label>
      {auto && (
        <Field label="미리 등록" htmlFor="rc-ahead" hint="고른 기간만큼 내역에 미리 넣고, 달마다 이어서 채워요. 여기서 금액을 고치면 앞으로 나갈 내역도 바뀌어요.">
          <select id="rc-ahead" name="aheadMonths" defaultValue={values?.ahead_months ?? 3} className={inputClass}>
            <option value={0}>안 함 (그날 등록)</option>
            {[1, 2, 3, 6, 12].map((m) => (
              <option key={m} value={m}>
                {m}개월 치
              </option>
            ))}
          </select>
        </Field>
      )}
      {auto && (
        <div>
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input type="checkbox" name="shiftHolidays" defaultChecked={values?.shift_holidays ?? false} aria-describedby="rc-shift-hint" className="size-4 accent-[var(--accent)]" />
            쉬는 날이면 다음 평일로
          </label>
          <p id="rc-shift-hint" className="text-xs text-muted">토·일·공휴일에는 빠지지 않는 통장 자동이체에 켜세요. 쉬는 날에도 결제되는 카드 구독은 끄세요.</p>
        </div>
      )}
      <p className="text-xs text-muted">시작일이 지난 날짜여도 오늘부터 등록해요.{endMode === "count" && " 횟수는 시작일부터 세요."}</p>
      <Field label="종류" htmlFor="rc-type">
        <select id="rc-type" name="type" value={type} onChange={(e) => setType(e.target.value)} className={inputClass}>
          <option value="expense">지출</option>
          <option value="income">수입 (월급 등)</option>
          <option value="transfer">이체 (적금·카드대금)</option>
        </select>
      </Field>
      {visible.length > 0 && (
        <Field label="카테고리" htmlFor="rc-category">
          <select id="rc-category" name="categoryId" defaultValue={values?.category_id ?? ""} className={inputClass}>
            <option value="">정하지 않음</option>
            {visible.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>
      )}
      {paymentMethods.length > 0 && (
        <Field label="결제수단" htmlFor="rc-pm">
          <select id="rc-pm" name="paymentMethodId" defaultValue={values?.payment_method_id ?? ""} className={inputClass}>
            <option value="">정하지 않음</option>
            {paymentMethods.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </Field>
      )}
      <Field label="알아볼 키워드" htmlFor="rc-keyword" hint="거래 메모나 가맹점에 이 글자가 있으면 처리된 것으로 봐요. 비우면 이름을 써요.">
        <input id="rc-keyword" name="keyword" maxLength={40} defaultValue={values?.keyword} className={inputClass} />
      </Field>
      <FormError error={state?.error} />
      <SubmitButton>{item ? "수정 저장" : "추가"}</SubmitButton>
      {values && (
        <Link href="/recurring" className="block text-center text-sm text-muted">
          취소
        </Link>
      )}
    </form>
  );
}
