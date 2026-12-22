# 우리집 가계부

부부가 함께 쓰는 공동 가계부 웹앱입니다. 휴대폰 홈 화면에 추가하면 앱처럼 쓸 수 있습니다(PWA).

- **입력과 검색** — 수입·지출을 직접 입력하거나 말로 추가합니다. 달력에서 날짜별 내역을 보고, 지출내역·메모·가게 이름으로 검색합니다. 삭제한 내역은 30일 안에 복구할 수 있습니다.
- **예산과 리포트** — 홈에서 오늘까지 쓴 돈과 앞으로 나갈 돈을 확인합니다. 리포트에서 카테고리나 결제수단을 누르면 합계에 포함된 내역이 열립니다.
- **반복 결제와 할부** — 반복 결제를 기본 3개월 치 미리 등록하고, 아직 나가지 않은 내역은 ‘예정’으로 표시합니다.
- **알림 가져오기** — 은행·카드 알림을 확인 후 등록하거나 규칙으로 자동 등록합니다. 한 건만 상대에게 부탁하거나 카드별로 함께 보고, 필요 없는 알림은 다음부터 막을 수 있습니다.
- **함께 쓰기** — 같은 가계부에서 내역을 공유하고, 내역에 댓글을 달거나 상대에게 메시지와 푸시 알림을 보낼 수 있습니다.

[업데이트 내역](CHANGELOG.md) · [GitHub 이슈](https://github.com/bong8230/Budget-book/issues) · [GitHub 릴리스](https://github.com/bong8230/Budget-book/releases) · [커밋 기록](docs/COMMITS.md)

자세한 명세는 [docs/SPEC.md](docs/SPEC.md), 알림 가져오기 설정은 [docs/IMPORT_SETUP.md](docs/IMPORT_SETUP.md)를 보세요.

## 기술 스택

Next.js 15 (App Router) · TypeScript · Tailwind CSS 4 · Supabase (Postgres, Auth, Realtime, RLS) · Vercel

## 로컬 실행

```sh
npm install
cp .env.example .env.local   # Supabase 키 등을 채운다
npm run dev
```

### Supabase 준비

1. [Supabase](https://supabase.com)에서 프로젝트를 만듭니다.
2. `supabase/migrations/`의 SQL을 순서대로 실행합니다. SQL Editor에 붙여 넣거나 `supabase db push`를 씁니다.
3. Authentication → URL Configuration에 사이트 주소와 `/auth/callback`을 추가합니다.
4. 프로젝트 URL과 키를 `.env.local`에 넣습니다.

## 스크립트

| 명령 | 설명 |
|---|---|
| `npm run dev` | 개발 서버 |
| `npm run build` | 프로덕션 빌드 |
| `npm run typecheck` | 타입 검사 |
| `npm run lint` | ESLint |
| `npm test` | 단위 테스트 (Vitest) |

## 보안

공개 저장소입니다. `.env*` 파일은 `.gitignore`로 제외되며, 키는 Vercel 환경변수로만 설정합니다.
