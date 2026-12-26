# 눈금 (Notch)

연간, 월간, 일간, 이벤트 목표를 세우고 계획대로 가고 있는지 확인하는 웹 앱입니다.
화면은 기기나 브라우저의 언어를 따라 한국어 또는 영어로 뜨고, 언제든 바꿀 수 있습니다.

## 실행하기

Node.js 22가 필요합니다. 데이터베이스는 따로 설치하지 않아도 됩니다.

```bash
npm install
cp .env.example .env.local   # BETTER_AUTH_SECRET을 채웁니다
npm run dev                  # http://localhost:3000
```

로컬에서는 앱 안에 내장된 Postgres가 `.data/`에 데이터를 저장합니다. 한 번에 한 프로세스만 열 수 있으니
`npm run dev`와 `npm start`를 동시에 띄우지 마세요. `.data/`를 지우면 처음 상태로 돌아갑니다.

## 배포하기

무료 요금제로 쓸 수 있는 Vercel(앱)과 Neon(Postgres)에 맞춰 두었습니다.

1. <https://vercel.com/new>에서 이 저장소를 가져옵니다(Import). Environment Variables에 `BETTER_AUTH_SECRET`을 넣고
   Deploy를 누릅니다. 아직 데이터베이스가 없어서 이 첫 배포는 실패합니다.
2. 만들어진 프로젝트의 Storage에서 Neon 데이터베이스를 만들어 연결합니다. 지역은 앱과 같은 Singapore를 고릅니다.
   `DATABASE_URL`은 저절로 들어갑니다.
3. Deployments에서 실패한 배포를 다시 배포합니다(Redeploy).

그다음부터는 `main`에 push할 때마다 배포됩니다. 데이터베이스 변경은 배포 때 먼저 적용됩니다(`vercel.json`).

휴대폰에서는 프로젝트의 Domains에 나온 주소를 열고 브라우저 메뉴에서 "홈 화면에 추가"를 고르면 앱처럼 열립니다.

| 환경 변수            | 내용                                                                       |
| -------------------- | -------------------------------------------------------------------------- |
| `BETTER_AUTH_SECRET` | 로그인 세션 서명에 쓰는 긴 무작위 문자열. 만드는 명령은 `.env.example`에 있습니다 |
| `DATABASE_URL`       | Postgres 연결 주소. 있으면 내장 데이터베이스 대신 씁니다                   |
| `BETTER_AUTH_URL`    | 사이트 주소. Vercel에서는 비워 두고, 다른 곳에 배포할 때만 넣습니다          |

다른 곳에 배포할 때는 스키마가 바뀔 때마다 `DATABASE_URL`을 넣고 `npm run db:migrate`를 실행합니다.

## 코드 구조

- `src/lib/plan.ts`: 핵심 규칙. 각 목표가 오늘 어디까지 왔어야 하는지, 무엇을 챙겨야 하는지 계산합니다. 순수 함수만 있습니다.
- `src/lib/store.ts`: 목표와 기록을 읽고 씁니다. 모든 함수가 로그인한 사람의 id로 거릅니다.
- `src/lib/actions.ts`: 화면이 부르는 서버 동작. 매번 로그인과 입력값을 확인합니다.
- `src/lib/session.ts`: 로그인 확인과 "오늘" 날짜. 날짜는 사용자의 시간대를 따릅니다.
- `src/lib/i18n/`: 문구(`ko.ts`, `en.ts`)와 날짜, 숫자 형식. `en.ts`에 빠진 문구가 있으면 타입 검사가 실패합니다.
- `src/proxy.ts`: 언어를 골라 `src/app/[lang]/`의 화면으로 연결합니다. 주소에는 언어가 드러나지 않습니다.
- `drizzle/`: 데이터베이스 변경 이력. `src/lib/db/schema.ts`를 고친 뒤 `npm run db:generate`로 만듭니다.

## 검사

```bash
npm test
npm run typecheck
npm run lint
npm run build
```
