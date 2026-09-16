# GMS 비용 우선 후보 제한

> 2026-09-16 리뷰 반영: 현재 기본값은 **정렬 후 상한**이다. 아래 설명과 명령을 갱신했다.
> 전체 단계·수정 이유는 [11년 실행 계획](ELEVEN_YEAR_BACKTEST_EXECUTION_PLAN_2026-09-16.md)을 따른다.

## 변경과 이유

- 기존 3곳·5건 문턱은 표본 상위 목록 대부분을 버렸다. 제목별로 사건이 나뉘는 현재 군집에 부적합했다.
  이제 `intake-policy.v3-ranked-cap`는 기본 최소 1곳·1건이며 기존 보도량 우선 정렬을 유지한다.
  단독 보도도 정렬 후 상한 안이면 처리할 수 있다. 3/5는 명시적으로 선택하는 실험 옵션이다.
- 이미 생성된 candidates 파일은 다시 만들지 않아도 historical collector가 동일한 수치 조건을 검사한다.
  기본값은 하루 최대 2개, 한 프로세스 최대 20개 후보이다. 원문 fetch와 GMS 호출 전에 제한한다.
  원문 확보·검수 실패가 나도 제한 밖 후보로 채우지 않는다. 무한한 시도 비용을 막기 위해서다.
- 수치가 없거나 잘못된 후보는 제외한다. 제외 사유와 `costGate` 설정·개수를 결과/manifest에 기록한다.
- 의미 검수와 제목 검수는 유지한다. 비용 제한을 이유로 검수를 통과했다고 거짓 표기하지 않는다.

상한 때문에 여전히 **recall 축소**가 발생할 수 있으며 중요 뉴스 보존을 보증하지 않는다.
publisherCount는 매체 도메인 수이지 독립 편집국 수가 아니다. 통신사 전재도 포함될 수 있다.
현재 군집의 제목/날짜 키 때문에 같은 사건이 여러 군집으로 나뉘면 큰 사건도 이 문턱에서 탈락할 수 있다.
실제 후보 파일의 잔존율과 주요 사건 골드셋 누락은 아직 측정하지 않았다.
Spark 전체 모집단 집계 및 burst baseline을 이 기준으로 줄이지 않는다.
historical CLI 및 `pipeline.py`의 Spark 통합 경로에 후보 상한을 명시 전달한다.
통합 경로는 GMS 예산도 전달하며, 프로그램 직접 호출은 기본 `root/gms-campaign`을 공유한다.
일반 realtime 수집에는 보도량/일별 상한을 적용하지 않지만 pipeline을 통한 실행은 GMS 예산과 실행 후보 cap을 받는다.
저수준 `news.collect` 직접 호출 등 다른 프로그램은 예산 객체를 직접 전달해야 한다.

## 서버 적용

현재 실행 중 작업에는 새 코드가 소급 적용되지 않는다. 결과/캐시를 보존한 뒤 새 코드로 별도 소규모 실행한다.
`AI/.env` 및 실행 환경의 `GMS_MODEL`은 코드 기본값보다 우선한다.
기존 `gpt-5.4-nano` 값이 있으면 기본값 변경만으로는 바뀌지 않는다.
실제 작업을 시작하는 **같은 셸**에서 아래처럼 지정하고 유효 모델만 출력한다. 키는 출력하지 않는다.

```bash
export GMS_MODEL=gpt-5-nano
python -c 'from classet_news.settings import GMSSettings; print(GMSSettings().model)'
```

systemd/컨테이너에서 실행한다면 해당 서비스/컨테이너의 환경 설정을 수정한 뒤 제어된 재시작이 필요하다.
새 실행에는 다음 제한 옵션을 명시한다(기존 candidates/mode/output/version 등 필수 인자는 유지).

```bash
python -m classet_data.news collect \
  --candidates <기존-candidates.json> --analysis-mode CATALOG \
  --output <새-실험-디렉터리> --version <실험-버전> \
  --min-publishers 1 --min-articles 1 --gms-per-day-cap 2 --gms-story-cap 20 \
  --max-gms-calls 8 --max-credits 200 --completion-cap 1500 \
  --gms-campaign-dir <모든-백필-실행의-공유-원장> --gms-campaign-max-credits 200 \
  --expected-gms-model gpt-5-nano \
  --gms-cache-dir <공유-모델-캐시>
```

RETROSPECTIVE_BACKTEST 실행은 기존 mode 및 market-context 인자를 유지한다.
200은 **소규모 검증용 추정 예산 예시**이지 GMS 실청구액 차단 기능이 아니다.
기본 추정 단가는 구모델 관측값이며 새 모델에서 보수적인 값이라고 보증하지 않는다.
소액 실행 대시보드 대조 후 `--prompt-credit-per-token`, `--completion-credit-per-token`으로 검증 단가를 지정한다.
토큰 상한 때문에 결과가 잘리면 자동으로 한도를 올리거나 무제한 재실행하지 않는다.
호출·후보 cap과 `--max-credits`는 실행별이다. campaign은 **같은 원장 디렉터리**를 공유하는 실행의
예약/정산 크레딧을 누적 합산하고 동시 시작을 막는다. 원장은 호출 전에 갱신하며 종료 결과 ledger만 합산하지 않는다.
중단 요청이나 파일 저장 실패는 잠금을 남긴다. 자동 해제하지 말고 로그/대시보드 대조 후 복구한다.
이전 소모/다른 팀 작업/다른 원장 디렉터리는 자동 합산되지 않는다. 기존 잔액을 확인한 뒤 campaign cap을 정한다.
`--per-day-cap`/`--story-cap`은 collector의 기존 호환 별칭이며 새 명령에는 GMS 접두사 이름을 쓴다.
historical CLI는 campaign 경로를 필수로 요구한다. 통합 CLI도 추출 실행 시 필요하나 `--collect-only`에는 필요 없다.
이 제한만으로 11년 전체를 10만 크레딧 안에 완성한다고 보증하지 않는다.
실제 실험에서는 최종 발행 수, 목적별 호출/토큰, 비용, 탈락 사유를 함께 보고 다음 임계값을 결정한다.
