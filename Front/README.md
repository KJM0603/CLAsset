# CLAsset 프론트엔드

클라셋 웹 클라이언트입니다. 성향·지식 테스트, 단계형 학습(Chapter 1~3), 전략 실험실(포트폴리오 리허설), 결과 해석과 AI 튜터, 마이페이지 화면을 제공합니다.

| 영역      | 사용 기술                                            |
| --------- | ---------------------------------------------------- |
| 앱        | React 19, TypeScript 5.9, React Router 8             |
| 빌드·개발 | Vite 7, @vitejs/plugin-react                         |
| 스타일    | Tailwind CSS 4, 디자인 토큰(`src/styles/tokens.css`) |
| 차트      | ApexCharts (`components/ui/chart` 래퍼로만 사용)     |
| 테스트    | Vitest, Testing Library, jsdom                       |
| 품질      | ESLint, Prettier (루트 Husky·lint-staged·commitlint) |

정확한 버전은 `package.json`이 정본입니다.

## 개발 환경

- Node.js **22.23.2** (`.nvmrc`), 지원 범위 22.12 이상 ~ 23 미만
- npm **10.9.8**

Node 버전 관리 도구가 있다면 이 디렉터리의 `.nvmrc` 값을 선택합니다. Windows의 nvm-windows에서는 `nvm install 22.23.2`, `nvm use 22.23.2`를 사용합니다. npm 버전은 `npm --version`으로 확인합니다.

## 설치와 실행

저장소 루트에서 공통 품질 도구와 프론트 의존성을 각각 설치합니다.

```sh
npm ci
npm --prefix Front ci
npm --prefix Front run dev
```

개발 서버는 http://127.0.0.1:5173 입니다. 포트가 사용 중이면 다른 포트로 바꾸지 않고 종료합니다.

브라우저의 `/api/...` 요청은 Vite가 `http://localhost:8080`에 그대로 전달합니다. 운영에서는 nginx가 같은 경로를 백엔드로 전달하므로 API 주소를 빌드에 넣지 않습니다.

백엔드 없이 개발할 때는 목 모드로 실행합니다. 자세한 내용은 [API 연동과 목 모드](#api-연동과-목-모드)를 참고합니다.

```sh
npm --prefix Front run dev:mock
```

루트의 `npm ci`는 Husky 훅도 활성화합니다. 루트는 공통 ESLint·Husky·lint-staged·commitlint를, Front는 React·Vite·TypeScript·Tailwind와 프론트 ESLint·Prettier를 관리합니다. npm workspace는 사용하지 않습니다.

## 명령

아래 명령은 `Front`에서 실행합니다.

| 명령                   | 역할                                                |
| ---------------------- | --------------------------------------------------- |
| `npm run dev`          | 실제 API 프록시 개발 서버와 HMR                     |
| `npm run dev:mock`     | 목 API 개발 서버와 HMR                              |
| `npm run test`         | Vitest 단발 실행                                    |
| `npm run lint`         | ESLint 검사                                         |
| `npm run lint:fix`     | ESLint 자동 수정                                    |
| `npm run typecheck`    | 앱과 Vite 설정의 strict 타입 검사                   |
| `npm run format`       | Prettier 포맷 적용                                  |
| `npm run format:check` | 포맷 검사                                           |
| `npm run check`        | 린트·포맷·타입 검사                                 |
| `npm run check:hooks`  | 임시 저장소에서 커밋 훅 동작 검증(루트 의존성 필요) |
| `npm run build`        | 타입 검사 후 `dist/`에 빌드                         |
| `npm run preview`      | 빌드 결과 로컬 확인                                 |

루트에서는 `npm run check:front`, `npm run build:front`로 같은 검사와 빌드를 실행할 수 있습니다.

## 디렉터리 구조

```text
Front
├── src
│   ├── app            라우터(App.tsx)
│   ├── pages          라우트 단위 페이지 조합
│   ├── features       기능 전용 UI·훅·API·타입
│   │   ├── auth           로그인·회원가입, 세션, 인증/게스트 라우트 가드
│   │   ├── diagnosis      성향·지식 테스트
│   │   ├── learning       Chapter 1~3 학습, 수료 상태
│   │   ├── rehearsal      전략 실험실, 결과, 보관함
│   │   ├── interpretation 결과 해석 섹션
│   │   └── tutor          AI 튜터 런처·채팅 창
│   ├── components
│   │   ├── ui         여러 기능에서 쓰는 공통 UI (chart 포함)
│   │   ├── layout     AppLayout·DiagnosisLayout, 헤더, 하단 내비게이션
│   │   └── landing    랜딩 전용 연출
│   ├── api            공통 fetch 클라이언트(client.ts)와 오류 타입
│   ├── mocks          목 API 핸들러·데이터·시나리오
│   ├── styles         tokens.css(디자인 토큰), globals.css(Tailwind·폰트·전역)
│   ├── assets         이미지·폰트, 변환 산출물(optimized), imageAssets.ts
│   └── test           Vitest 공통 설정과 테스트 도구
├── public             파비콘, 웹 매니페스트, 폰트 라이선스
├── vite/mockApi.ts    목 모드 개발 서버 플러그인
├── scripts            커밋 훅 검증, 이미지 변환 도구
└── docs               프론트 문서
```

- `@/`는 `src/`입니다. TypeScript와 Vite에 같은 별칭을 설정했습니다.
- 새 기능 코드는 `features/<기능>`에 두고, 두 기능 이상에서 쓰게 되면 UI는 `components/ui`로, 유틸리티는 `lib`로 옮깁니다. `lib`처럼 아직 없는 폴더는 첫 파일을 만들 때 생성합니다.
- API 요청 함수는 `features/<기능>/api.ts`에 두고 `src/api/client.ts`를 통해 호출합니다. 호출 경로는 환경과 관계없이 상대 경로 `/api/...`입니다.
- `components/ui/chart`는 ApexCharts 공용 래퍼(`ApexChart`)와 `DonutChart`, `ValueLineChart`, 자산군 색 매핑입니다. 화면은 ApexCharts를 직접 쓰지 않고 이 컴포넌트를 사용합니다. 색은 `tokens.css`의 `--color-asset-*` 변수를 문자열로 넘깁니다.
- 차트를 쓰는 화면은 라우트 단위로 lazy 로드합니다. 랜딩·홈만 초기 번들에 둡니다.

## 라우트

| 경로                                             | 화면                         | 접근        |
| ------------------------------------------------ | ---------------------------- | ----------- |
| `/`                                              | 랜딩                         | 누구나      |
| `/diagnosis`, `/diagnosis/result`                | 성향·지식 테스트와 결과      | 누구나      |
| `/login`, `/signup`                              | 로그인·회원가입              | 비로그인    |
| `/home`                                          | 홈                           | 로그인      |
| `/learning`                                      | 학습 개요                    | 로그인      |
| `/learning/chapters/1/:pageId?`                  | Chapter 1 학습               | 로그인      |
| `/learning/chapters/2/:situationCode?`           | Chapter 2 자산 배분          | 로그인      |
| `/learning/chapters/2/compare`                   | Chapter 2 비교               | 로그인      |
| `/learning/chapters/3`                           | Chapter 3 전략 확정          | 로그인      |
| `/learning/chapter3/:scenarioId/result`          | Chapter 3 결과               | 로그인      |
| `/rehearsal`                                     | 전략 실험실                  | 로그인      |
| `/rehearsal/result/:portfolioId`                 | 실행 결과·해석·AI 튜터       | 로그인      |
| `/rehearsal/result/:portfolioId/issues/:issueId` | 경제 이슈 상세               | 로그인      |
| `/mypage`                                        | 마이페이지(보관함)           | 로그인      |
| `/auth/continue`                                 | 가입 후 테스트 결과 이어받기 | 로그인      |
| `/dev/ui`                                        | 공통 UI 데모                 | 개발 환경만 |

정의는 `src/app/App.tsx`에 있습니다. 로그인 여부는 `features/auth`의 `AuthenticatedRoute`·`GuestOnlyRoute`가 판정합니다. `/dev/ui`는 `import.meta.env.DEV`에서만 라우팅되어 프로덕션 빌드에 포함되지 않습니다.

## API 연동과 목 모드

- `npm run dev`는 `/api/...`를 `http://localhost:8080`으로 프록시합니다.
- `npm run dev:mock`에서는 `vite/mockApi.ts` 플러그인이 개발 서버 미들웨어로 `/api` 요청에 직접 응답합니다. service worker를 쓰지 않아 브라우저 상태와 무관합니다. 과거 MSW worker가 등록된 브라우저는 개발자 도구에서 기존 worker를 해제합니다.
- 핸들러 진입점은 `src/mocks/handlers.ts`의 `handleMockRequest(request, pageSearch)`입니다. 담당하지 않는 요청은 `null`을 반환해 실제 프록시로 넘깁니다.
- 화면은 목 여부와 관계없이 같은 `features/<기능>/api.ts`를 사용합니다. 화면에서 `src/mocks`나 목데이터를 직접 import하지 않습니다.
- 목은 개발 서버의 `mock` 모드에서만 동작하며 프로덕션 빌드에 포함되지 않습니다.
- 페이지 URL에 `?mockScenario=<값>`을 붙이면 지연·오류·빈 응답을 재현합니다. 값은 API 요청이 아니라 요청을 보낸 페이지 URL(`Referer`)에서 읽습니다.

엔드포인트, 시나리오 전체 목록, 시연 절차는 [docs/mock-api.md](docs/mock-api.md)에 정리했습니다.

## 스타일 사용

Tailwind 4 Vite 플러그인을 사용합니다. Preflight가 기본 초기화를 담당하므로 별도 reset은 추가하지 않습니다. Tailwind 소스 탐색은 `src`로 한정하여 `local-only` 참고 자료를 포함하지 않습니다.

```tsx
<section className="rounded-card border border-border bg-card p-6">
  <h2 className="text-title text-text-1">학습 커리큘럼</h2>
  <p className="text-body text-text-2">본문</p>
</section>
```

색은 `bg-primary`, `text-error-text`, `bg-asset-stock`처럼 의미로 선택합니다. 성공 상태와 현금 자산처럼 값이 같아도 토큰은 분리합니다. 색만으로 상태·자산을 구분하지 않고 이름을 함께 표시합니다. 일반 CSS에서는 `var(--color-primary)` 형태로 참조합니다.

간격은 8px 단위(기본 Tailwind `gap-2/4/6/8/10`, CSS `--space-1`부터 `--space-5`)를 우선 사용합니다. 기본 Tailwind spacing 단위를 바꾸지 않아 기존 유틸리티 크기와 충돌하지 않습니다. page-container는 최대 1200px, 좌우 여백은 모바일 20px·768px 이상 24px입니다. 390px·1440px은 디자인 확인 폭이며 중간 폭도 유동적으로 표시합니다.

타입은 display/title/subtitle/body/caption, 모서리는 control/panel/card/modal 토큰을 사용합니다. 버튼 등 조작 요소에는 최소 `min-h-touch`(44px)를 적용하고 키보드 포커스를 숨기지 않습니다. 현재는 라이트 테마만 제공합니다.

폰트는 Pretendard 1.3.9의 WOFF2 하나(약 2MB)를 로컬에서 불러오고 `font-display: swap`으로 대체 글꼴을 먼저 표시합니다. 라이선스는 `public/fonts/LICENSE.txt`에 두어 빌드 결과에도 포함합니다. 토큰 기준은 CLAsset 디자인 시스템 v0.3의 기본 색·타입·간격입니다.

공통 UI 컴포넌트의 variant와 상태는 개발 서버의 http://127.0.0.1:5173/dev/ui 에서 확인합니다.

## 이미지 에셋

큰 이미지는 `scripts/optimize-images.mjs`로 WebP 등으로 변환해 `src/assets/optimized`에 두고, 화면은 생성된 `src/assets/imageAssets.ts` manifest로 참조합니다. 변환 대상과 폭은 `scripts/image-assets.config.mjs`에 적은 것만 처리합니다.

변환 도구의 `sharp`는 앱 의존성이 아니라 `local-only/image-tools`에 따로 설치합니다. 빌드 때마다 돌리는 도구가 아니라 에셋을 바꿀 때만 손으로 실행합니다.

아래 명령은 `Front`에서 실행합니다. `local-only/image-tools`가 없으면 첫 줄이 폴더와 `package.json`을 만듭니다.

```sh
npm install sharp --prefix local-only/image-tools
node scripts/optimize-images.mjs --compare   # 포맷 비교만, 파일을 쓰지 않음
node scripts/optimize-images.mjs             # 변환과 manifest 생성
```

변환 결과와 manifest는 커밋합니다. 원본 이미지는 지우지 않습니다.

## 코드 품질과 검증

- 루트 pre-commit 훅이 변경된 프론트 JS/TS에 ESLint 자동 수정과 Prettier를 순서대로 적용합니다. CSS·JSON·HTML·Markdown에는 Prettier를 적용합니다. 전체 검사와 빌드는 커밋 훅에서 실행하지 않습니다.
- commit-msg 훅이 Jira 커밋 메시지 규칙을 검사합니다. 규칙은 루트 `CONVENTION.md`를 따릅니다.
- 포맷은 들여쓰기 2칸, 세미콜론, 작은따옴표, LF입니다. 루트 lint-staged가 Front npm 스크립트를 호출해 Front의 ESLint·Prettier 설정으로 검사합니다.
- PR 전에는 `npm run check`, `npm run test`, `npm run build`를 실행합니다. `check`는 소스를 자동 수정하지 않습니다. ESLint 오류는 실패하며 `no-console` 등 경고는 실패로 처리하지 않습니다.
- Front만 설치해도 `check`, `test`, `build`가 가능합니다. `check:hooks`와 Git 훅은 루트 의존성이 필요합니다.
- `check:hooks`는 임시 저장소에서 실제 Husky 훅을 실행하여 자동 포맷, 부분 스테이징 보존, ESLint 오류 차단, commitlint, local-only 제외를 확인합니다. 실제 작업 트리의 스테이징은 건드리지 않으며, 조사할 수 있도록 임시 저장소 경로를 출력하고 보존합니다.
- 테스트 공통 설정은 `src/test/setup.ts`입니다. jsdom에서 ApexCharts를 그릴 수 없어 Vitest에서는 `ApexChart` 래퍼를 `src/test/apexChartStub.tsx`로 대체합니다(`vite.config.ts`의 `test.alias`).

## Git과 로컬 참고 자료

- 루트와 Front의 `package-lock.json`을 모두 커밋합니다. 의존성 변경에는 해당 `package.json`과 lockfile을 함께 반영합니다.
- `local-only/`는 와이어프레임 등 개인 참고 자료와 로컬 도구를 두는 경로입니다. Git·ESLint·Prettier 대상에서 제외합니다.
- `local-only/`는 앱에서 import하거나 빌드 입력으로 사용하지 않습니다. 이 폴더가 없어도 설치·검사·빌드가 가능해야 합니다.
- 앱에서 쓰는 에셋은 `src/assets` 또는 `public`에 복사해 커밋합니다.
- `node_modules`, `dist`, 캐시, 로그, coverage, 실제 `.env` 파일은 커밋하지 않습니다. 비밀값이 없는 `.env.example`은 예외입니다.
