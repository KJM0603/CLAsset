# GMS 비용 우선 후보 제한

## 변경과 이유

- 기존 intake는 다수 매체·다수 기사를 우선 정렬할 뿐 단독 보도를 반드시 제외하지 않았다.
  이제 `intake-policy.v2-major-news`는 매체 도메인 수 3 이상, URL dedup 후 기사 수 5 이상만 선택한다.
  같은 매체의 기사 100건도 매체 수 조건을 넘지 못하면 제외한다.
- 이미 생성된 candidates 파일은 다시 만들지 않아도 historical collector가 동일한 수치 조건을 검사한다.
  기본값은 하루 최대 2개, 한 프로세스 최대 20개 후보이다. 원문 fetch와 GMS 호출 전에 제한한다.
  원문 확보·검수 실패가 나도 제한 밖 후보로 채우지 않는다. 무한한 시도 비용을 막기 위해서다.
- 수치가 없거나 잘못된 후보는 제외한다. 제외 사유와 `costGate` 설정·개수를 결과/manifest에 기록한다.
- 의미 검수와 제목 검수는 유지한다. 비용 제한을 이유로 검수를 통과했다고 거짓 표기하지 않는다.

이는 비용 우선의 **의도적인 recall 축소**이며 중요 뉴스 보존을 보증하지 않는다.
publisherCount는 매체 도메인 수이지 독립 편집국 수가 아니다. 통신사 전재도 포함될 수 있다.
현재 군집의 제목/날짜 키 때문에 같은 사건이 여러 군집으로 나뉘면 큰 사건도 이 문턱에서 탈락할 수 있다.
실제 후보 파일의 잔존율과 주요 사건 골드셋 누락은 아직 측정하지 않았다.
Spark 전체 모집단 집계 및 burst baseline을 이 기준으로 줄이지 않는다.
일반 realtime `collect`/다른 runner에는 이 제한을 적용하지 않았다. 아래 historical CLI가 대상이다.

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
  --min-publishers 3 --min-articles 5 --per-day-cap 2 --story-cap 20 \
  --max-gms-calls 8 --max-credits 200 --completion-cap 1500 \
  --gms-cache-dir <공유-모델-캐시>
```

RETROSPECTIVE_BACKTEST 실행은 기존 mode 및 market-context 인자를 유지한다.
200은 **소규모 검증용 추정 예산 예시**이지 GMS 실청구액 차단 기능이 아니다.
현재 추정 단가는 기존 모델 기준 보수적 값이며 새 모델의 실제 청구 비율은 대시보드와 대조해야 한다.
토큰 상한 때문에 결과가 잘리면 자동으로 한도를 올리거나 무제한 재실행하지 않는다.
호출·후보·예산 제한은 프로세스별이며 날짜별 여러 프로세스나 다른 runner를 실행하면 합산되지 않는다.
이 제한만으로 11년 전체를 10만 크레딧 안에 완성한다고 보증하지 않는다.
실제 실험에서는 최종 발행 수, 목적별 호출/토큰, 비용, 탈락 사유를 함께 보고 다음 임계값을 결정한다.
