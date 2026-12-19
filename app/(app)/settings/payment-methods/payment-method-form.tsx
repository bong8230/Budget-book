"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import type { PaymentMethod } from "@/lib/db/types";
import { Field, FormError, SubmitButton, inputClass, useGo } from "@/components/form-bits";
import { savePaymentMethodAction } from "../../actions";

export function PaymentMethodForm({ method, meId }: { method?: PaymentMethod; meId: string }) {
  const [state, action] = useActionState(savePaymentMethodAction, undefined);
  useGo(state);
  const [kind, setKind] = useState<PaymentMethod["kind"]>(method?.kind ?? "card");
  const [billingDay, setBillingDay] = useState(String(method?.billing_day ?? ""));
  return (
    <form action={action} className="space-y-3">
      {method && <input type="hidden" name="id" value={method.id} />}
      <Field label="이름" htmlFor="pm-name">
        <input id="pm-name" name="name" required maxLength={40} defaultValue={method?.name} placeholder="예: 신한 체크카드" className={inputClass} />
      </Field>
      <fieldset className="space-y-1">
        <legend className="text-sm text-muted">종류</legend>
        <div className="grid grid-cols-3 gap-2 text-sm">
          {(
            [
              ["card", "카드"],
              ["account", "통장"],
              ["cash", "현금"],
            ] as const
          ).map(([value, label]) => (
            <label key={value} className="flex h-11 cursor-pointer items-center justify-center rounded-xl border border-line has-[:checked]:border-accent has-[:checked]:bg-accent has-[:checked]:text-accent-ink">
              <input type="radio" name="kind" value={value} checked={kind === value} onChange={() => setKind(value)} className="sr-only" />
              {label}
            </label>
          ))}
        </div>
      </fieldset>
      <Field label="알림 키워드" htmlFor="pm-keywords" hint="쉼표로 구분. 알림 문자에 나오는 카드사 이름이나 끝 4자리를 넣으세요. 예: 신한, 1234">
        <input id="pm-keywords" name="keywords" maxLength={300} defaultValue={method?.keywords.join(", ")} className={inputClass} />
      </Field>
      {kind === "card" && (
        <div className="space-y-1">
          <div className="grid grid-cols-2 gap-2">
            <Field label="카드 결제일" htmlFor="pm-billing">
              <select id="pm-billing" name="billingDay" value={billingDay} onChange={(e) => setBillingDay(e.target.value)} className={inputClass}>
                <option value="">안 씀 (체크카드)</option>
                <DayOptions />
              </select>
            </Field>
            {billingDay && (
              <Field label="이용 기간 마지막 날" htmlFor="pm-cutoff">
                <select id="pm-cutoff" name="cutoffDay" defaultValue={method?.billing_cutoff_day ?? 31} className={inputClass}>
                  <DayOptions />
                </select>
              </Field>
            )}
          </div>
          <p className="text-xs text-muted">
            정해 두면 홈에서 다음 카드값을 미리 보여줘요. 이용 기간은 카드사와 결제일마다 다르니 카드 앱에서 확인하세요. 예: 14일에 전달 1일~말일 사용분이 나가면 ‘14일’과 ‘말일’
          </p>
        </div>
      )}
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="mine" defaultChecked={method ? method.owner_id === meId : true} className="size-4 accent-[var(--accent)]" />내 결제수단 (끄면 공용)
      </label>
      <FormError error={state?.error} />
      <SubmitButton>{method ? "수정 저장" : "추가"}</SubmitButton>
      {method && (
        <Link href="/settings/payment-methods" className="block text-center text-sm text-muted">
          취소
        </Link>
      )}
    </form>
  );
}

function DayOptions() {
  return Array.from({ length: 31 }, (_, i) => i + 1).map((day) => (
    <option key={day} value={day}>
      {day === 31 ? "말일" : `${day}일`}
    </option>
  ));
}
