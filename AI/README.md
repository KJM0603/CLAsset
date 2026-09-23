# Classet 데이터·뉴스 파이프라인

데이터 서버에서 수집·가공하고 검증 가능한 파일을 전달하는 코드입니다. 서비스의 사용자 요청에서 AI 서버를 호출하거나 AI에서 서비스 DB에 직접 쓰지 않습니다.

```text
KRX·ECOS / GDELT·기사 원문
  → 원본 캐시 → 가격 품질 검사 / 뉴스 v2.8 추출·한국어 검수
  → 뉴스 전달 묶음 생성·체크섬 검증
  → 서비스 측 검증·트랜잭션 반입 → PostgreSQL → Spring 구간 매칭 API
```

현재 수집기, 뉴스 검증, 로컬 미리보기, 재개 가능한 수집 실행기, 뉴스 파일 전달 규약과 Spring 서비스 DB 반입·구간 매칭 API를 구현했습니다. **실데이터 묶음의 운영 환경 반입과 검증된 금융 총수익 버전 발행은 아직 남아 있습니다.** 금융 참고 계산은 실제 가격을 사용하지만 주식 배당을 제외하므로 명세의 총수익 백테스트 결과로 사용하면 안 됩니다. 배당·분할·상폐·편입 시점 등의 검증이 부족하면 금융 준비 상태를 통과시키지 않습니다.

## 설치

원천 가격의 배당·비용 정책과 근거 파일은 [오프라인 정책 점검 도구](../docs/tutor-rag/source-policy-audit/README.md)로 확인할 수 있습니다. Python 표준 라이브러리만 사용하며 서비스 키가 필요하지 않습니다. 정책 명세·검수 근거가 없으면 미확인 상태를 유지합니다.

저장소 루트 기준입니다. Python 3.12 이상이 필요합니다. lock은 데이터 서버 버전에 맞춘 Python 3.12 의존성 고정 목록이며 Windows / CPython 3.12.14에서 깨끗한 설치와 자동 테스트를 검증했습니다. Linux·Hadoop/Spark 실행은 데이터 서버에서 별도 검증해야 합니다.

```powershell
python -m venv AI/.venv
AI/.venv/Scripts/python.exe -m pip install -r AI/requirements.lock -e AI/news-pipeline -e AI/data-pipeline
AI/.venv/Scripts/python.exe -m pip check
```

uv 사용 환경은 `uv venv AI/.venv` 이후 `uv pip install --python AI/.venv/Scripts/python.exe -r AI/requirements.lock -e AI/news-pipeline -e AI/data-pipeline`로 설치할 수 있습니다. Linux에서는 Python 경로를 `AI/.venv/bin/python`으로 바꿉니다. 두 패키지를 함께 설치해야 합니다. 프롬프트·스키마·미리보기 HTML은 wheel에도 포함합니다. 기본 환경 파일·출력 경로는 저장소 설치 기준이므로 wheel 단독 배포에서는 환경변수와 출력 경로를 명시하세요.

GDELT 대량 축소 잡은 별도 패키지입니다. 데이터 서버의 PySpark 4.1.3 환경에서 `uv pip install --python ~/venv/bin/python -e AI/spark-pipeline`로 설치하고 [Spark 실행 안내](spark-pipeline/README.md)를 따릅니다.

실수집에만 `AI/.env.example`을 참고해 `AI/.env`를 설정합니다. 기존 파일을 덮어쓰지 말고 필요한 키만 추가하세요. KRX·ECOS 키는 각 금융 원천, GMS 키는 뉴스 추출·검수에 사용합니다. 서비스 DB 계정은 필요 없습니다. 임시 폴더의 키·캐시·실제 산출물은 이 저장소로 복사하지 않았습니다.

## 네트워크 없는 검사와 전달 샘플

```powershell
AI/.venv/Scripts/python.exe -m unittest discover -s AI/news-pipeline/tests -v
AI/.venv/Scripts/python.exe -m unittest discover -s AI/data-pipeline/tests -v
AI/.venv/Scripts/python.exe -m classet_data.delivery validate --bundle AI/fixtures/handoff/bundles/fixture-handoff.v1 --allow-fixtures
AI/.venv/Scripts/python.exe -m classet_data.delivery receive-demo --bundle AI/fixtures/handoff/bundles/fixture-handoff.v1 --destination AI/output/receiver --allow-fixtures
```

샘플은 합성 뉴스 3건이며 투자 판단이나 실제 뉴스 검증에 사용하지 않습니다. 기본 검증은 합성 자료를 거절합니다. 동일 파일을 다시 받으면 `ALREADY_RECEIVED`, 같은 버전에 다른 내용이면 충돌 오류를 반환합니다. `receive-demo`는 파일 수신 검증이며 DB 반입기가 아닙니다.

## 실제 수집과 로컬 확인

```powershell
AI/.venv/Scripts/python.exe -m classet_data --output AI/output/preview run --start-date 2025-09-25 --end-date 2025-09-26 --news-timestamp 20250925000000 --article-limit 3 --collect-only
AI/.venv/Scripts/python.exe -m classet_data --output AI/output/preview serve --port 8091
```

`--collect-only`를 제거하면 GMS 호출과 비용이 발생하며, 통합 CLI에도 `--gms-campaign-dir`이 필요합니다. 예시의 수집 전용 명령은 이 옵션 없이 실행할 수 있습니다. 모델 호출 명령의 구조는 아래와 같습니다.

```powershell
AI/.venv/Scripts/python.exe -m classet_data --output AI/output/preview run --start-date 2025-09-25 --end-date 2025-09-26 --news-timestamp 20250925000000 --article-limit 2 --gms-campaign-dir AI/output/gms-campaign --gms-campaign-max-credits 200 --max-gms-calls 8 --max-credits 200 --completion-cap 1500 --expected-gms-model gpt-5-nano --gms-cache-dir AI/output/gms-model-cache
```

**지금 이 예시로 장기 실행하지 마세요.** 인자 구성을 보여주는 예시이며, [새 모델 실전 검증](docs/GMS_NANO_SMALL_RUN_VERIFICATION_2026-09-16.md)에서 1500 cap은 추론만으로 소진되어 0/3건 생성됐습니다. 새 모델 출력 설정 검증이 먼저입니다. 기본 8회·추정 200크레딧은 소규모 실험용이고 실제 청구 보증이 아닙니다. GMS_MODEL 환경 설정과 expected model이 다르면 원문/금융 수집 전에 중단합니다.

> 수정 이유: campaign이 필수인 현재 CLI에서 이전 설명대로 collect-only만 제거하면 첫 실행부터 실패합니다. 수집 전용과 유료 호출 예시를 구분하고 미검증 cap의 실험 실패도 함께 표시했습니다.

한 번의 뉴스 timestamp는 15분 아카이브 하나이며 한 달 전체 수집이 아닙니다. 과거 검증에서는 timestamp를 명시하세요. 날짜 전체를 재개하며 수집하는 방법과 호출 한도는 [반복 수집 실행기](data-pipeline/INCREMENTAL_COLLECTION.md)를 따릅니다. 스케줄러는 별도로 연결해야 하며 예약만으로 인증·네트워크 오류가 해결되지 않습니다. 기존 임시 폴더에서 예약한 수집 작업은 이 저장소로 자동 이전되지 않습니다.

8091 화면과 SQLite는 개발 검증용입니다. Front에서 이 서버를 호출하도록 연결하지 않습니다. 실제 서비스 API 구현은 Back에서 진행합니다.

## 구조와 병합 범위

- `news-pipeline`: v2.8 프롬프트·출처 검증·한국어 출력·구간 뉴스 조회 계약
- `data-pipeline`: 수집·참고 계산·총수익 검증·재개 실행·뉴스 전달 파일 검증
- `spark-pipeline`: GDELT ZIP 분산 파싱·일별 집계·세 그물 후보 축소·군집·구간 품질 보고서
- `fixtures/handoff`: 합성 3건의 검토 가능한 전달 예시
- [Spark 표본 검증 결과](docs/GDELT_SPARK_VALIDATION_2026-09-09.md), [반입 계약](docs/HANDOFF_CONTRACT.md), [API·ERD 검토](docs/API_ERD_REVIEW.md), [MR 준비 상태](docs/MR_READINESS.md)

실제 output/cache, 가상환경, 비밀값은 Git에서 제외합니다. 공통 Git 훅 설치는 저장소 루트 README의 `npm ci`를 따르세요. 훅 통과와 Python 테스트 통과는 별개입니다. 이번 AI 변경은 Flyway V1~V3를 수정하지 않습니다.
