"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { SubmitButton, inputClass } from "@/components/form-bits";
import { commentAction, type CommentState } from "./actions";

const QUICK = ["이거 뭐 산 거예요?", "어디에 쓴 거예요?", "카테고리 확인해 주세요"];

/** answer 가 있으면 상대방이 물어본 내역이다. 지출내역과 카테고리를 바로 채우면서 답한다 */
export function CommentForm({ id, answer }: { id: string; answer?: { title: string; categoryId: string | null; categories: { id: string; name: string }[] } }) {
  const [state, action] = useActionState<CommentState, FormData>(commentAction, undefined);
  const [body, setBody] = useState("");
  const [title, setTitle] = useState(answer?.title ?? "");
  const [categoryId, setCategoryId] = useState(answer?.categoryId ?? "");
  const [shown] = useState(answer); // 처음 보여 준 값. 무엇을 바꿨는지 서버가 비교한다
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (state?.ok) setBody("");
  }, [state]);

  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="id" value={id} />
      {answer && (
        <>
          <input type="hidden" name="answer" value="1" />
          <input type="hidden" name="categoryId" value={categoryId} />
          <input type="hidden" name="shownTitle" value={shown?.title ?? ""} />
          <input type="hidden" name="shownCategoryId" value={shown?.categoryId ?? ""} />
          <div className="space-y-1">
            <label htmlFor="answer-title" className="block text-sm text-muted">
              무엇에 썼나요?
            </label>
            <input id="answer-title" name="title" maxLength={200} autoComplete="off" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="예: 기저귀" className={inputClass} />
          </div>
          {answer.categories.length > 0 && (
            <div role="group" aria-label="카테고리" className="flex flex-wrap gap-1.5">
              {answer.categories.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={categoryId === c.id}
                  onClick={() => setCategoryId(c.id)}
                  className={`h-9 rounded-full border px-3.5 text-sm ${categoryId === c.id ? "border-accent bg-accent text-accent-ink" : "border-line bg-surface"}`}
                >
                  {c.name}
                </button>
              ))}
            </div>
          )}
        </>
      )}
      <div className="space-y-1">
        <label htmlFor="comment-body" className="block text-sm text-muted">
          {answer ? "한마디 (안 써도 돼요)" : "댓글"}
        </label>
        <input ref={inputRef} id="comment-body" name="body" maxLength={200} autoComplete="off" value={body} onChange={(e) => setBody(e.target.value)} placeholder={answer ? "" : "물어볼 내용을 적어주세요"} className={inputClass} />
      </div>
      {!answer && (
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
      )}
      <SubmitButton pendingText="보내는 중…">{answer ? "저장하고 답하기" : "댓글 남기기"}</SubmitButton>
      {state && (
        <p role="status" className={`text-sm ${state.ok ? "text-accent" : "text-expense"}`}>
          {state.message}
        </p>
      )}
    </form>
  );
}
