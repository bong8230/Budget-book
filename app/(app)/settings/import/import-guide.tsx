"use client";

import { useEffect, useState } from "react";
import { CopyField } from "./device-tokens";

type Platform = "ios" | "android";

const SMS_BODY = '{"text": "<단축어 입력>", "source": "sms"}';
const ANDROID_BODY = '{"text": "%제목% %본문%", "source": "notification", "app": "%패키지명%"}';

/** 폰 종류별 자동 가져오기 설정 안내 */
export function ImportGuide() {
  const [platform, setPlatform] = useState<Platform>("ios");
  const [origin, setOrigin] = useState("");

  useEffect(() => {
    setOrigin(window.location.origin);
    if (/android/i.test(navigator.userAgent)) setPlatform("android");
  }, []);

  const webhook = `${origin}/api/import`;
  const tab = "h-9 flex-1 rounded-full text-sm";

  return (
    <div id="import-guide" className="mt-4 scroll-mt-4 border-t border-line pt-4">
      <h3 className="text-sm font-semibold">설정 방법</h3>
      <div role="tablist" aria-label="폰 종류" className="mt-2 flex rounded-full bg-surface-2 p-0.5">
        {(
          [
            ["ios", "아이폰"],
            ["android", "안드로이드"],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={platform === key}
            onClick={() => setPlatform(key)}
            className={`${tab} ${platform === key ? "bg-accent font-semibold text-accent-ink" : "text-muted"}`}
          >
            {label}
          </button>
        ))}
      </div>

      <div role="tabpanel" className="mt-3 space-y-3 text-sm">
        {platform === "ios" ? (
          <>
            <p className="rounded-xl bg-surface-2 p-3 text-xs leading-relaxed">
              아이폰은 다른 앱의 <b>푸시 알림</b>을 어떤 앱도 읽을 수 없게 막혀 있어요. 그래서 <b>문자</b>로 오는 알림만 가져올 수 있어요.
              카드사·은행 앱에서 승인·입출금 알림을 <b>문자(SMS)</b>로 받도록 신청하세요. 카드사에 따라 월 몇백 원이 붙을 수 있어요.
            </p>
            <ol className="list-decimal space-y-2 pl-5">
              <li>위에서 이 폰의 토큰을 만들고 <b>헤더 Authorization</b> 값을 복사해 두세요.</li>
              <li>
                <b>단축어</b> 앱 → 아래 <b>자동화</b> → <b>+</b> → <b>메시지</b>
              </li>
              <li>
                <b>메시지 포함</b>에 <code>원</code> 입력 → <b>즉시 실행</b> 선택 (알림 끄기 권장)
              </li>
              <li>
                <b>새로운 빈 자동화</b> → 동작 <b>URL 콘텐츠 가져오기</b> 추가
              </li>
              <li>
                URL에 웹훅 주소를 넣고, 펼쳐서 다음처럼 정하세요.
                <ul className="mt-1 list-disc space-y-0.5 pl-4 text-xs text-muted">
                  <li>방법: POST</li>
                  <li>헤더: 키 Authorization, 값 = 복사한 Bearer 값</li>
                  <li>본문 요청: JSON — text = 단축어 입력(메시지), source = sms</li>
                </ul>
              </li>
              <li>카드로 결제해 보고 위 기기 목록의 <b>마지막 수신</b> 시각이 바뀌면 성공이에요.</li>
            </ol>
            <CopyField label="웹훅 주소" value={webhook} />
            <CopyField label="본문 형식 (참고)" value={SMS_BODY} />

            <h4 id="siri-guide" className="scroll-mt-4 border-t border-line pt-3 font-semibold">“시리야, 가계부”로 말해서 추가</h4>
            <p className="text-xs text-muted">화면을 열지 않고 “마트에서 3천원 결제했어”라고 말하면 바로 추가돼요. 무료예요 (AI를 쓰지 않아요).</p>
            <ol className="list-decimal space-y-2 pl-5">
              <li>
                <b>단축어</b> 앱 → <b>단축어</b> 탭 → 오른쪽 위 <b>+</b> → 이름을 <b>가계부</b>로 바꾸세요. 이 이름이 시리에게 부를 말이에요.
              </li>
              <li>
                동작 <b>텍스트 받아쓰기</b> 추가 (언어: 한국어)
              </li>
              <li>
                동작 <b>URL 콘텐츠 가져오기</b> 추가 → URL에 아래 <b>음성 주소</b>를 넣고 펼쳐서:
                <ul className="mt-1 list-disc space-y-0.5 pl-4 text-xs text-muted">
                  <li>방법: POST</li>
                  <li>헤더: 키 Authorization, 값 = 위에서 복사한 Bearer 값 (문자 가져오기와 같은 토큰)</li>
                  <li>본문 요청: JSON — 키 text, 값 = <b>받아쓴 텍스트</b></li>
                </ul>
              </li>
              <li>
                동작 <b>사전 값 가져오기</b> 추가 → 키 <code>message</code>
              </li>
              <li>
                동작 <b>텍스트 말하기</b> 추가 → 시리가 “마트 3,000원 추가했어요”처럼 결과를 읽어줘요.
              </li>
              <li>“시리야, 가계부” → 시리가 물으면 “마트에서 3천원 결제했어”라고 말하세요.</li>
            </ol>
            <CopyField label="음성 주소" value={`${origin}/api/voice`} />
          </>
        ) : (
          <>
            <p className="rounded-xl bg-surface-2 p-3 text-xs leading-relaxed">
              안드로이드는 카드·은행 <b>앱 푸시 알림</b>과 <b>문자</b>를 모두 가져올 수 있어요. 알림을 전달하는 무료 앱 <b>Message487</b>을 쓰세요.
            </p>
            <ol className="list-decimal space-y-2 pl-5">
              <li>
                <a href="https://f-droid.org/packages/life.andre.message487/" target="_blank" rel="noreferrer" className="text-accent underline">
                  Message487
                </a>
                을 설치하세요.
              </li>
              <li>위에서 이 폰의 토큰을 만들고 <b>토큰</b> 값을 복사하세요.</li>
              <li>
                Message487 아래 <b>Connection</b>에서 다음을 채우고 <b>Save and send test event</b>를 누르세요.
                <ul className="mt-1 list-disc space-y-0.5 pl-4 text-xs text-muted">
                  <li>Webhook URL: 아래 웹훅 주소</li>
                  <li>Webhook token: 복사한 토큰 (앞에 Bearer를 붙이지 마세요)</li>
                  <li>Device code: 아무 이름 (예: my-phone)</li>
                </ul>
              </li>
              <li>
                아래 <b>Journal</b>에 <b>Accepted by webhook</b>이나 HTTP 성공이 보이면 연결된 거예요. 시험 내용은 가계부에 남지 않아요.
              </li>
              <li>
                <b>Sources</b>에서 <b>Notifications</b>를 켜고 알림 접근을 허용한 뒤, <b>카드·은행 앱만</b> 고르세요. 고른 앱의 알림은 모두 가계부 서버로 전송돼요.
              </li>
              <li>
                카드 알림을 문자로 받으면 <b>Incoming SMS</b>도 켜세요. 이때 문자 앱은 앱 목록에서 고르지 마세요.
              </li>
              <li>
                휴대폰 설정 → 배터리에서 Message487을 <b>제한 없음</b>으로 바꿔야 화면이 꺼져 있어도 전달돼요.
              </li>
              <li>카드로 결제해 보고 홈의 종 모양(확인 대기)에 내역이 들어오면 성공이에요.</li>
            </ol>
            <CopyField label="웹훅 주소" value={webhook} />
            <details className="text-xs text-muted">
              <summary>다른 알림 전달 앱을 쓸 때</summary>
              <p className="my-2">방법은 POST, 헤더 Authorization에 Bearer로 시작하는 값, 본문은 아래 형식의 JSON으로 정하세요. % 자리에는 그 앱이 주는 변수를 넣으세요.</p>
              <CopyField label="본문 형식" value={ANDROID_BODY} />
            </details>
            <p className="text-xs text-muted">
              같은 결제가 문자와 앱 알림으로 두 번 와도 괜찮아요. 금액이 같고 10분 안에 온 알림은 하나로 합쳐요.
            </p>
            <p className="rounded-xl bg-surface-2 p-3 text-xs leading-relaxed">
              <b>말로 추가</b>: 홈 화면의 가계부 아이콘을 <b>길게 누르고 ‘말로 추가’</b>를 고르면 바로 마이크가 켜져요. 앱 첫 화면의 입력칸에 글로 써도 돼요.
            </p>
          </>
        )}
        <p className="text-xs text-muted">
          입금·출금·승인·결제가 들어간 알림만 저장하고 나머지는 버려요. 가져온 내역은 바로 등록되지 않고 확인 대기함에 쌓여요.
        </p>
      </div>
    </div>
  );
}
