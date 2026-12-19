"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { SubmitButton } from "@/components/form-bits";
import { sendMessageAction, type MessageState } from "./actions";

const QUICK = ["오늘 쓴 돈 입력해 주세요", "가계부 확인해 주세요", "장 볼 것 있어요?", "고마워요"];

export function MessageForm() {
  const [state, action] = useActionState<MessageState, FormData>(sendMessageAction, undefined);
  const [body, setBody] = useState("");
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (state?.saved) setBody("");
  }, [state]);

  return (
    <form action={action} className="space-y-3">
      <div className="rounded-2xl border border-line bg-surface p-3 focus-within:border-accent">
        <label htmlFor="message-body" className="sr-only">
          메시지
        </label>
        <textarea
          ref={inputRef}
          id="message-body"
          name="body"
          rows={3}
          maxLength={100}
          required
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="전할 말을 적어주세요"
          className="block w-full resize-none bg-transparent text-base outline-none placeholder:text-muted/60"
        />
        <p className="tabular text-right text-xs text-muted">{body.length}/100</p>
      </div>
      <div role="group" aria-label="자주 쓰는 말" className="flex flex-wrap gap-1.5">
        {QUICK.map((text) => (
          <button
            key={text}
            type="button"
            onClick={() => {
              setBody(text);
              inputRef.current?.focus();
            }}
            className="h-9 rounded-full border border-line bg-surface px-3.5 text-sm"
          >
            {text}
          </button>
        ))}
      </div>
      <SubmitButton pendingText="보내는 중…">보내기</SubmitButton>
      {state && (
        <p role="status" className={`text-sm ${state.ok ? "text-accent" : "text-expense"}`}>
          {state.message}
        </p>
      )}
    </form>
  );
}
