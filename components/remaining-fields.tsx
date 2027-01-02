"use client";

import { useState } from "react";
import { Field, inputClass } from "@/components/form-bits";
import { formatWon, todayIso } from "@/components/format";
import { monthlyDue, paidThroughChoices, paymentsLeft } from "@/lib/recurring/remaining";

const MAX = 600;
const fmt = new Intl.NumberFormat("ko-KR");
const digits = (value: string, length: number) => value.replace(/\D/g, "").slice(0, length);
const long = (iso: string) => `${iso.slice(0, 4)}년 ${Number(iso.slice(5, 7))}월 ${Number(iso.slice(8))}일`;

type Props = { mode: "paid" | "balance"; /** 첫 결제일 */ startDate: string; amount: number; /** 수정할 때: 총 횟수와 오늘까지 낸 횟수 */ initial?: { total: number; paid: number } };

/** 낸 횟수나 남은 금액으로 마지막 결제일을 구한다. 계산한 날짜를 끝나는 날로 저장한다 */
export function RemainingFields({ mode, startDate, amount, initial }: Props) {
  const [total, setTotal] = useState(initial ? String(initial.total) : "");
  const [paid, setPaid] = useState(initial ? String(initial.paid) : "");
  const [balance, setBalance] = useState("");
  const [picked, setPicked] = useState<string | null>(null);
  const day = Number(startDate.slice(8));
  const { dates, latest } = paidThroughChoices(startDate, todayIso(), mode === "paid" && paid ? Number(paid) : null);
  // 시작일을 바꿔 결제일이 달라지면 고른 날짜가 목록에서 사라진다
  const through = picked && dates.includes(picked) ? picked : latest;

  const plan = mode === "balance" && Number(balance) > 0 && amount > 0 ? paymentsLeft(Number(balance), amount) : null;
  const left = mode === "paid" ? (total && paid ? Number(total) - Number(paid) : null) : (plan?.count ?? null);
  const end = left !== null && left >= 1 && left <= MAX ? monthlyDue(through, left, day) : null;

  return (
    <div className="space-y-3 rounded-xl border border-line p-3">
      {mode === "paid" ? (
        <div className="grid grid-cols-2 gap-3">
          <Field label="총 횟수" htmlFor="rc-total">
            <input id="rc-total" name="totalCount" inputMode="numeric" required value={total} onChange={(e) => setTotal(digits(e.target.value, 3))} placeholder="84" className={`${inputClass} tabular`} />
          </Field>
          <Field label="낸 횟수" htmlFor="rc-paid">
            <input id="rc-paid" inputMode="numeric" required value={paid} onChange={(e) => setPaid(digits(e.target.value, 3))} placeholder="17" className={`${inputClass} tabular`} />
          </Field>
        </div>
      ) : (
        <Field label="남은 금액" htmlFor="rc-balance" hint="이자가 따로 붙으면 실제 횟수와 다를 수 있어요.">
          <input
            id="rc-balance"
            inputMode="numeric"
            required
            value={balance ? fmt.format(Number(balance)) : ""}
            onChange={(e) => setBalance(digits(e.target.value, 11))}
            className={`${inputClass} tabular text-right`}
          />
        </Field>
      )}
      <Field label="마지막으로 낸 결제일" htmlFor="rc-through">
        <select id="rc-through" value={through} onChange={(e) => setPicked(e.target.value)} className={inputClass}>
          {dates.map((date) => (
            <option key={date} value={date}>
              {long(date)}
            </option>
          ))}
        </select>
      </Field>
      <p role="status" className="text-sm">
        {end ? (
          <>
            앞으로 <b>{left}회</b>, <b>{long(end)}</b>에 끝나요
            {plan && plan.last !== amount && <span className="block text-xs text-muted">마지막 회차는 {formatWon(plan.last)}이에요. 내역에는 매달 같은 금액으로 들어가니 그때 고쳐주세요.</span>}
          </>
        ) : left === null ? (
          <span className="text-muted">{mode === "balance" && !amount ? "위에 매달 내는 금액을 먼저 적어주세요" : "입력하면 마지막 결제일을 알려드려요"}</span>
        ) : (
          <span className="text-expense">{left < 1 ? "낸 횟수가 총 횟수보다 적어야 해요" : `남은 횟수는 ${MAX}회까지만 정할 수 있어요`}</span>
        )}
      </p>
      <input type="hidden" name="endDate" value={end ?? ""} />
    </div>
  );
}
