/* 브라우저 음성 인식(Web Speech API) 최소 타입 */
export type Recognition = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
};
export type RecognitionCtor = new () => Recognition;

export type RecognitionSession = {
  /** 듣기를 마치고 지금까지의 결과를 받는다 */
  stop(): void;
  /** 결과를 버리고 끝낸다. 이후 콜백은 불리지 않는다 */
  cancel(): void;
};

type Handlers = {
  onText(text: string): void;
  onError(code: string): void;
  /** 세션마다 한 번만 불린다. 오류로 끝났으면 빈 문자열 */
  onEnd(finalText: string): void;
};

/** 한국어 음성 인식을 한 번 시작한다. 시작하지 못하면 null */
export function startRecognition(Ctor: RecognitionCtor, handlers: Handlers): RecognitionSession | null {
  let finalText = "";
  let done = false;

  try {
    const rec = new Ctor();
    rec.lang = "ko-KR";
    rec.interimResults = true;
    rec.continuous = false;
    rec.onresult = (e) => {
      if (done) return;
      let interim = "";
      finalText = "";
      for (let i = 0; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) finalText += r[0].transcript;
        else interim += r[0].transcript;
      }
      handlers.onText((finalText || interim).trim());
    };
    // 권한 거부 때 error 뒤에 end 가 오지 않는 브라우저가 있을 수 있어, error 에서 바로 끝낸다
    rec.onerror = (e) => {
      if (done) return;
      done = true;
      handlers.onError(e.error);
      handlers.onEnd("");
    };
    rec.onend = () => {
      if (done) return;
      done = true;
      handlers.onEnd(finalText.trim());
    };
    rec.start();
    return {
      stop: () => rec.stop(),
      cancel: () => {
        done = true;
        rec.abort();
      },
    };
  } catch {
    done = true;
    return null;
  }
}
