# CLAsset 프론트엔드

React·Vite·TypeScript 실행 기반과 코드 품질 설정입니다. UI 스타일 시스템은 S15P21A607-29, API 환경변수·프록시는 S15P21A607-30에서 구성합니다.

## 개발 버전

- Node.js **22.23.2** (`.nvmrc`), 지원 범위 22.12 이상 ~ 23 미만
- npm **10.9.4**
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

루트의 `npm ci`는 기존 Husky 훅도 활성화합니다. 루트는 ESLint·Prettier·lint-staged·commitlint를, Front는 React·Vite·TypeScript를 관리합니다. 별도 npm workspace는 사용하지 않습니다.

## 명령

아래 명령은 `Front`에서 실행합니다.

| 명령                   | 역할                              |
| ---------------------- | --------------------------------- |
| `npm run dev`          | 개발 서버와 HMR                   |
| `npm run lint`         | ESLint 검사                       |
| `npm run lint:fix`     | ESLint 자동 수정                  |
| `npm run typecheck`    | 앱과 Vite 설정의 strict 타입 검사 |
| `npm run format`       | Prettier 포맷 적용                |
| `npm run format:check` | 포맷 검사                         |
| `npm run check`        | 린트·포맷·타입 검사               |
| `npm run build`        | 타입 검사 후 `dist/`에 빌드       |
| `npm run preview`      | 빌드 결과 로컬 확인               |

루트에서는 `npm run check:front`, `npm run build:front`도 사용할 수 있습니다. PR 전에는 두 명령을 실행합니다. `check`는 소스를 자동 수정하지 않습니다. TypeScript 검사 캐시는 node_modules 내부에 생성됩니다. ESLint 오류는 실패하며 기존 `no-console`을 포함한 경고는 실패로 처리하지 않습니다.

## 커밋과 코드 품질

기존 루트 pre-commit 훅이 변경된 프론트 JS/TS에 ESLint 자동 수정과 Prettier를 순서대로 적용합니다. CSS·JSON·HTML·Markdown에는 Prettier를 적용합니다. commit-msg의 Jira 커밋 메시지 규칙은 그대로 유지합니다. 전체 검사와 빌드는 커밋 훅에서 실행하지 않습니다.

포맷은 들여쓰기 2칸, 세미콜론, 작은따옴표, LF를 사용합니다. 루트 ESLint·Prettier 설정을 공통으로 참조합니다.

## Git과 로컬 참고 자료

- 루트와 Front의 `package-lock.json`을 모두 커밋합니다. 의존성 변경에는 해당 package.json과 lockfile을 함께 반영합니다.
- `local-only/`는 Claude Design 와이어프레임 등 개인 참고 자료를 보관하는 경로입니다. Git·ESLint·Prettier 대상에서 제외합니다.
- `local-only/`는 앱에서 import하거나 빌드 입력으로 사용하지 않습니다. 이 폴더가 없어도 설치·검사·빌드가 가능해야 합니다.
- 실제 앱에서 사용할 에셋은 후속 디자인 작업에서 선별해 소스 관리 경로로 복사하고 커밋합니다.
- node_modules, dist, 캐시, 로그, coverage, 실제 .env 파일은 커밋하지 않습니다. 비밀값이 없는 `.env.example`은 예외입니다.
- 환경변수·API 프록시는 아직 구성하지 않았습니다. 후속 티켓에서 기존 Infra 환경변수 규칙과 맞춥니다.
