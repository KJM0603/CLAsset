# CLAsset 프론트엔드

React·Vite·TypeScript 실행 기반과 코드 품질 설정입니다. 디렉터리·스타일 기반은 S15P21A607-29에서, API 개발 프록시는 S15P21A607-30에서 구성했습니다.

## 개발 버전

- Node.js **22.23.2** (`.nvmrc`), 지원 범위 22.12 이상 ~ 23 미만
- npm **10.9.8**
- TypeScript **5.9.3**
- React / React DOM **19.2.8**
- Vite **7.3.6** / @vitejs/plugin-react **5.2.0**

Node 버전 관리 도구가 있다면 이 디렉토리의 `.nvmrc` 값을 선택합니다. Windows의 nvm-windows에서는 `nvm install 22.23.2`, `nvm use 22.23.2`를 사용합니다. npm 버전은 `npm --version`으로 확인합니다.

## 설치와 실행

저장소 루트에서 공통 품질 도구와 프론트 의존성을 각각 설치합니다.

```sh
npm ci
npm --prefix Front ci
npm --prefix Front run dev
```

개발 서버는 http://localhost:5173 입니다. 포트가 사용 중이면 자동으로 다른 포트를 선택하지 않고 종료합니다.

브라우저의 `/api/...` 요청은 Vite가 `http://localhost:8080`에 그대로 전달합니다. 운영에서는 nginx가 같은 경로를 백엔드로 전달하므로 API 주소를 빌드에 넣지 않습니다.

백엔드 없이 테스트 API를 개발할 때는 목 모드로 실행합니다.

```sh
npm --prefix Front run dev:mock
```

목 모드는 개발 서버가 `/api` 요청에 직접 응답하지만, 화면은 실제 연동과 동일한 `src/features/diagnosis/api.ts` 요청 함수를 사용합니다. 화면에서 `src/mocks`나 목데이터를 직접 import하지 않습니다.

루트의 `npm ci`는 기존 Husky 훅도 활성화합니다. 루트는 공통 ESLint·Husky·lint-staged·commitlint를, Front는 React·Vite·TypeScript·Tailwind 및 프론트 ESLint·Prettier를 관리합니다. 별도 npm workspace는 사용하지 않습니다.

## 명령

아래 명령은 `Front`에서 실행합니다.

| 명령                   | 역할                              |
| ---------------------- | --------------------------------- |
| `npm run dev`          | 실제 API 프록시 개발 서버와 HMR   |
| `npm run dev:mock`     | 목 테스트 API 개발 서버와 HMR     |
| `npm run test`         | Vitest 단발 실행                  |
| `npm run lint`         | ESLint 검사                       |
| `npm run lint:fix`     | ESLint 자동 수정                  |
| `npm run typecheck`    | 앱과 Vite 설정의 strict 타입 검사 |
| `npm run format`       | Prettier 포맷 적용                |
| `npm run format:check` | 포맷 검사                         |
| `npm run check`        | 린트·포맷·타입 검사               |
| `npm run build`        | 타입 검사 후 `dist/`에 빌드       |
| `npm run preview`      | 빌드 결과 로컬 확인               |

## 목 테스트 API

`npm run dev:mock`에서만 `vite/mockApi.ts` 플러그인이 개발 서버 미들웨어로 붙어 `/api` 요청에 직접 응답합니다. service worker를 쓰지 않으므로 브라우저의 worker 등록 상태와 무관하게 동작합니다. 지원하지 않는 `/api` 요청은 목이 `null`을 반환해 실제 프록시로 그대로 넘어갑니다.

- `POST /api/auth/login`: 입력한 계정으로 목 로그인
- `POST /api/auth/signup`: 입력한 닉네임으로 목 회원가입
- `GET /api/test/content`: 전체 8문항 조회
- `POST /api/test/result`: 전체 답변 제출, 판별 결과 조회
- `GET /api/learning/chapters/1`: Chapter 1의 7개 묶음·31개 학습 페이지 조회
- `GET /api/learning/status`: Chapter별 수료·해금 상태 조회. 수료는 개발 서버 메모리에만 남는다
- `POST /api/learning/chapters/{id}/complete`: 수료 저장. 직전 Chapter 미수료면 `409 PREVIOUS_CHAPTER_NOT_COMPLETED`

전략 실험실 목 API는 아래의 별도 시연 절에서 설명합니다.

인증 화면의 클라이언트 검증을 통과한 값은 목 모드에서 성공하며, 실제 계정이나 비밀번호를 저장하지 않습니다.

정상 응답은 추가 래핑 없이 본문을 반환합니다. 오류 응답은 필수 `status`, `code`, `message`와 필요한 경우 `details[]`를 반환합니다.

핸들러는 `src/mocks/handlers.ts`의 `handleMockRequest(request, pageSearch)` 하나로 들어옵니다. 표준 `Request`를 받아 `Response` 또는 `null`을 반환하는 순수 함수라, 테스트에서도 개발 서버 없이 그대로 호출합니다.

### 지연·오류 재현

목 모드로 실행한 뒤 현재 페이지 URL에 `mockScenario`를 추가합니다. 시나리오는 API 요청이 아니라 요청을 보낸 페이지 URL의 쿼리에서 `Referer` 헤더로 읽습니다.

| Query parameter                        | 재현 상태               |
| -------------------------------------- | ----------------------- |
| 없음                                   | 모든 요청 정상          |
| `?mockScenario=content-delay`          | 문항 조회 2초 지연      |
| `?mockScenario=content-error`          | 문항 조회 `500`         |
| `?mockScenario=result-delay`           | 결과 제출 2초 지연      |
| `?mockScenario=result-error`           | 결과 제출 `500`         |
| `?mockScenario=learning-content-delay` | Chapter 1 조회 2초 지연 |
| `?mockScenario=learning-content-error` | Chapter 1 조회 `500`    |
| `?mockScenario=learning-status-delay`  | 학습 상태 조회 2초 지연 |
| `?mockScenario=learning-status-error`  | 학습 상태 조회 `500`    |

예를 들어 `http://localhost:5173/diagnosis?mockScenario=result-error`로 접근하면 문항 조회는 정상 처리되고 결과 제출만 실패합니다. 알 수 없는 시나리오 값은 정상 응답으로 처리합니다.

```js
await fetch('/api/test/result', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ testVersion: 'stale-version', answers: [] }),
}).then(async (response) => ({
  status: response.status,
  body: await response.json(),
}));
```

### 실제 백엔드 전환

`npm run dev`에서는 목 미들웨어를 사용하지 않으며 같은 `/api/...` 요청을 `http://localhost:8080`으로 프록시합니다. 목은 개발 서버의 `mock` 모드에서만 동작하고 프로덕션 빌드에는 포함되지 않습니다. 과거 MSW worker가 등록된 브라우저는 개발자 도구에서 기존 worker를 해제합니다.

### 전략 실험실 목 시연

`npm run dev:mock` 실행 후 목 로그인 → 홈 → 전략 실험실로 이동합니다. 시작일 `2020-01-01`, 종료일 `2025-01-01`, 총 투자금과 현금 `100000`을 입력하면 실행과 `/rehearsal/result/1` 이동을 확인할 수 있습니다. 결과 화면의 일별 평가금액 그래프는 `components/ui/chart`의 `ValueLineChart`로 그립니다.

전략 실험실 API는 `GET /api/rehearsal/asset?type=ETF|STOCK&startDate=YYYY-MM-DD&endDate=YYYY-MM-DD` 및 `POST /api/rehearsal/backtest`입니다. 목 결과의 수익률은 시연용 0이며 실제 금융 계산이 아닙니다.

| `/rehearsal?mockScenario=` 값 | 재현 상태               |
| ----------------------------- | ----------------------- |
| `rehearsal-asset-empty`       | 조회 성공, 빈 종목 목록 |
| `rehearsal-asset-error`       | 조회 오류               |
| `rehearsal-asset-delay`       | 조회 2초 지연           |
| `rehearsal-backtest-error`    | 실행 오류               |
| `rehearsal-backtest-delay`    | 실행 2초 지연           |

카카오뱅크는 목 시작일이 `2021-08-06` 이상일 때만 조회됩니다. 선택 후 시작일을 `2020-01-01`로 바꾸면 금액을 유지한 채 재선택 안내와 실행 차단을 확인할 수 있습니다. 오류 시나리오는 고정 오류이므로 정상 복구 시연은 URL에서 시나리오를 제거한 후 진행합니다. 테스트에서는 첫 요청 실패 후 다음 요청 성공을 별도로 검증합니다.

종목 목록은 현재 소규모 목 데이터 기준 네이티브 select를 사용합니다. 실제 지원 종목 규모 확정 후 검색 UI 필요성을 확인합니다. 금액/최소 기간/지원 기간 정책은 서버가 최종 검증하며, 프론트는 정수·날짜·합계·종목 유효성을 검증합니다. 실행 POST는 자동 재시도하지 않습니다. 응답 유실 시 중복 실행 방지 정책은 백엔드 연동 시 확정해야 합니다.

### 결과 해석·AI 튜터 목

결과 화면의 "결과 해석"은 `GET /api/result/interpretation`, "AI 튜터"는 `POST /api/tutor/turns`를 씁니다. 해석은 결과 화면이 열릴 때 한 번만 조회해 해석 섹션과 튜터가 같이 씁니다. 해석 섹션은 "전체 기간 해석 보기"나 구간 카드로 펼치고 "해석 접기"로 다시 접습니다.

AI 튜터는 `capabilities.tutorAvailable`이 켜져 있을 때 화면 오른쪽 아래에 떠 있는 런처(말풍선 버튼)로 나타나고, 누르면 채팅 창이 열립니다. `sm` 이상에서는 뒤의 결과 화면을 계속 쓸 수 있는 비모달 패널이고 모바일에서는 전체 화면 시트입니다. 해석 섹션의 "AI 챗봇과 같이 읽어 보기"는 보고 있는 범위로 같은 창을 엽니다. 창을 닫거나 범위를 바꿔도 범위별 대화는 결과 화면을 떠날 때까지 남고, 창 안의 학습·사건 링크는 새 탭으로 엽니다.

목 해석은 목 실행 결과(구간 ID 1·2)로 만들고 `capabilities.tutorAvailable`을 켜 둡니다. 목 튜터는 실제 AI를 부르지 않고 `Q.EXPECTATION → Q.CHECK → Q.SUMMARY → Q.FREE` 흐름을 정해진 문장으로 재현하며, "사도 돼요?" 같은 조언 요청에는 `TEMPLATE_REDIRECT`로 답합니다.

| `/rehearsal/result/1?mockScenario=` 값 | 재현 상태                        |
| -------------------------------------- | -------------------------------- |
| `result-interpretation-delay`          | 해석 조회 2초 지연               |
| `result-interpretation-error`          | 해석 조회 `500`                  |
| `tutor-delay`                          | 튜터 답 2초 지연                 |
| `tutor-fallback`                       | 준비된 설명(`TEMPLATE_FALLBACK`) |
| `tutor-disabled`                       | 튜터 `404 TUTOR_DISABLED`        |
| `tutor-rate-limited`                   | 튜터 `429 TUTOR_RATE_LIMITED`    |
| `tutor-busy`                           | 튜터 `503 TUTOR_BUSY`            |

## 공통 UI 데모

개발 서버를 실행한 뒤 http://localhost:5173/dev/ui 에서 공통 UI 컴포넌트의 variant와 상태를 확인할 수 있습니다.

`/dev/ui`는 개발 환경에서만 라우팅되며 프로덕션 빌드에는 노출되지 않습니다.

루트에서는 `npm run check:front`, `npm run build:front`도 사용할 수 있습니다. PR 전에는 두 명령을 실행합니다. `check`는 소스를 자동 수정하지 않습니다. TypeScript 검사 캐시는 node_modules 내부에 생성됩니다. ESLint 오류는 실패하며 기존 `no-console`을 포함한 경고는 실패로 처리하지 않습니다.

## 커밋과 코드 품질

기존 루트 pre-commit 훅이 변경된 프론트 JS/TS에 ESLint 자동 수정과 Prettier를 순서대로 적용합니다. CSS·JSON·HTML·Markdown에는 Prettier를 적용합니다. commit-msg의 Jira 커밋 메시지 규칙은 그대로 유지합니다. 전체 검사와 빌드는 커밋 훅에서 실행하지 않습니다.

포맷은 들여쓰기 2칸, 세미콜론, 작은따옴표, LF를 사용합니다. Front의 ESLint·Prettier 설정을 사용합니다. 루트 lint-staged가 Front npm 스크립트를 호출해 같은 설정으로 검사합니다.

## Git과 로컬 참고 자료

- 루트와 Front의 `package-lock.json`을 모두 커밋합니다. 의존성 변경에는 해당 package.json과 lockfile을 함께 반영합니다.
- `local-only/`는 Claude Design 와이어프레임 등 개인 참고 자료를 보관하는 경로입니다. Git·ESLint·Prettier 대상에서 제외합니다.
- `local-only/`는 앱에서 import하거나 빌드 입력으로 사용하지 않습니다. 이 폴더가 없어도 설치·검사·빌드가 가능해야 합니다.
- 실제 앱에서 사용할 에셋은 후속 디자인 작업에서 선별해 소스 관리 경로로 복사하고 커밋합니다.
- node_modules, dist, 캐시, 로그, coverage, 실제 .env 파일은 커밋하지 않습니다. 비밀값이 없는 `.env.example`은 예외입니다.
- API 호출은 환경과 관계없이 상대 경로 `/api/...`를 사용합니다. 운영에서는 nginx가 같은 경로를 백엔드로 전달하므로 API 주소를 빌드에 넣지 않습니다.

## 디렉터리와 경로 별칭

- `src/app`: 앱 조립 지점. 현재 App은 스타일 확인용 임시 화면이며 실제 학습 기능이 아닙니다.
- `src/styles`: tokens.css는 디자인 토큰, globals.css는 Tailwind·폰트·전역 스타일 진입점입니다.
- `src/assets/fonts`: 배포할 Pretendard Variable WOFF2입니다. 라이선스 원문은 `public/fonts/LICENSE.txt`에 두어 빌드 결과에도 포함합니다.
- `scripts/check-hooks.mjs`: 임시 Git 저장소에서 커밋 훅 연결을 검증합니다.
- `pages`는 페이지 조합, `features/<기능>`는 기능 전용 UI·훅·타입, `components/ui`는 여러 기능에서 쓰는 UI, `lib`는 실제 공통 유틸리티에 사용합니다. 첫 파일을 만들 때 폴더도 생성합니다.
- `components/ui/chart`: Recharts 기반 공용 차트(`DonutChart`, `ValueLineChart`)와 자산군 색 매핑입니다. 화면은 Recharts를 직접 쓰지 않고 이 컴포넌트를 사용합니다. 색은 `tokens.css`의 `--color-asset-*` 변수를 문자열로 넘깁니다.
- `src/test/setup.ts`: Vitest 공통 설정입니다. jsdom에 없는 `ResizeObserver`를 고정 크기로 대체해 반응형 차트가 테스트에서도 그려지게 합니다.
- `@/`는 `src/`입니다. TypeScript와 Vite에 같은 별칭을 설정했습니다.
- 새 프론트 코드·설정·문서는 Front 안에 둡니다. 기존 공통 설정은 필요한 부분만 수정합니다.

## 스타일 사용

Tailwind 4 Vite 플러그인을 사용합니다. Preflight가 기본 초기화를 담당하므로 별도 reset은 추가하지 않습니다. Tailwind 소스 탐색은 src로 한정하여 local-only 참고 자료를 포함하지 않습니다.

```tsx
<section className="rounded-card border border-border bg-card p-6">
  <h2 className="text-title text-text-1">학습 커리큘럼</h2>
  <p className="text-body text-text-2">본문</p>
</section>
```

색은 `bg-primary`, `text-error-text`, `bg-asset-stock`처럼 의미로 선택합니다. 성공 상태와 현금 자산처럼 값이 같아도 토큰은 분리합니다. 색만으로 상태·자산을 구분하지 않고 이름을 함께 표시합니다. 일반 CSS에서는 `var(--color-primary)` 형태로 참조합니다.

간격은 8px 단위(기본 Tailwind `gap-2/4/6/8/10`, CSS `--space-1`부터 `--space-5`)를 우선 사용합니다. 기본 Tailwind spacing 단위를 바꾸지 않아 기존 유틸리티 크기와 충돌하지 않습니다. page-container는 최대 1200px, 좌우 여백은 모바일 20px·768px 이상 24px입니다. 390px·1440px은 디자인 확인 폭이며 중간 폭도 유동적으로 표시합니다.

타입은 display/title/subtitle/body/caption, 모서리는 control/panel/card/modal 토큰을 사용합니다. 버튼 등 조작 요소에는 최소 `min-h-touch`(44px)를 적용하고 키보드 포커스를 숨기지 않습니다. 현재는 라이트 테마이며 다크 테마와 공통 컴포넌트 라이브러리는 후속 작업입니다.

폰트는 Pretendard 1.3.9의 WOFF2 하나(약 2MB)를 로컬에서 불러오고 `font-display: swap`으로 대체 글꼴을 먼저 표시합니다. 라이선스는 `public/fonts/LICENSE.txt`입니다. 글꼴과 토큰은 Git에 포함되며 local-only 없이 동작합니다. 토큰 기준은 CLAsset 디자인 시스템 v0.3의 기본 색·타입·간격입니다. 장식 애니메이션 등 기능별 값은 해당 기능에서 추가합니다.

## 검증

Front만 설치해도 `npm run check`, `npm run build`가 가능합니다. 공통 Git 훅을 사용하거나 `npm run check:hooks`를 실행하려면 루트 의존성도 설치해야 합니다.

`npm run check:hooks`는 임시 저장소에서 실제 Husky 훅을 실행하여 자동 포맷, 부분 스테이징 보존, ESLint 오류 차단, commitlint, local-only 제외를 확인합니다. 실제 작업 트리의 스테이징은 건드리지 않습니다. 조사 가능한 임시 저장소 경로를 출력하고 보존합니다.
