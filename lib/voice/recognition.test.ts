import { describe, expect, it, vi } from "vitest";
import { startRecognition, type Recognition } from "./recognition";

class FakeRecognition implements Recognition {
  static last: FakeRecognition;
  lang = "";
  interimResults = false;
  continuous = true;
  onresult: Recognition["onresult"] = null;
  onerror: Recognition["onerror"] = null;
  onend: Recognition["onend"] = null;
  start = vi.fn();
  stop = vi.fn();
  abort = vi.fn();
  constructor() {
    FakeRecognition.last = this;
  }
  say(transcript: string, isFinal: boolean) {
    this.onresult?.({ results: [Object.assign([{ transcript }], { isFinal })] });
  }
}

function setup() {
  const handlers = { onText: vi.fn(), onError: vi.fn(), onEnd: vi.fn() };
  const session = startRecognition(FakeRecognition, handlers);
  return { handlers, session, rec: FakeRecognition.last };
}

describe("startRecognition", () => {
  it("최종 결과를 end 때 한 번 넘긴다", () => {
    const { handlers, rec } = setup();
    rec.say("마트 3천", false);
    rec.say("마트 3천원 ", true);
    rec.onend?.();
    expect(handlers.onText).toHaveBeenLastCalledWith("마트 3천원");
    expect(handlers.onEnd).toHaveBeenCalledExactlyOnceWith("마트 3천원");
    expect(handlers.onError).not.toHaveBeenCalled();
  });

  it("권한 거부 뒤 end 가 오지 않아도 끝난 것으로 처리한다", () => {
    const { handlers, rec } = setup();
    rec.onerror?.({ error: "not-allowed" });
    expect(handlers.onError).toHaveBeenCalledExactlyOnceWith("not-allowed");
    expect(handlers.onEnd).toHaveBeenCalledExactlyOnceWith("");
  });

  it("오류 뒤 늦게 온 end 는 무시하고, 인식된 말도 자동 제출하지 않는다", () => {
    const { handlers, rec } = setup();
    rec.say("마트 3천원", true);
    const lateEnd = rec.onend;
    rec.onerror?.({ error: "network" });
    lateEnd?.();
    expect(handlers.onEnd).toHaveBeenCalledExactlyOnceWith("");
  });

  it("취소하면 중단하고 이후 이벤트를 넘기지 않는다", () => {
    const { handlers, session, rec } = setup();
    const { onend, onerror } = rec;
    session!.cancel();
    onerror?.({ error: "aborted" });
    onend?.();
    expect(rec.abort).toHaveBeenCalled();
    expect(handlers.onError).not.toHaveBeenCalled();
    expect(handlers.onEnd).not.toHaveBeenCalled();
  });

  it("시작하지 못하면 null 을 돌려준다", () => {
    class Broken extends FakeRecognition {
      start = vi.fn(() => {
        throw new Error("InvalidStateError");
      });
    }
    const handlers = { onText: vi.fn(), onError: vi.fn(), onEnd: vi.fn() };
    expect(startRecognition(Broken, handlers)).toBeNull();
    expect(handlers.onEnd).not.toHaveBeenCalled();
  });
});
