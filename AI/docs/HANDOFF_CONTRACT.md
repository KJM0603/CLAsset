# 뉴스 파일 전달 계약 초안 v1

이 계약은 백엔드·인프라 검토용입니다. 공용 API v4.1 응답 변경이나 실제 DB 테이블 확정을 의미하지 않습니다. 구현 스키마는 `data-pipeline/classet_data/delivery-schema.json`입니다.

## 전달 단위

`<datasetVersion>/` 아래 정확히 세 파일을 전달합니다.

| 파일 | 내용 |
| --- | --- |
| manifest.json | 종류·버전·생성시각·대상 날짜·건수·파일 크기·SHA-256·출처·생산 정책 버전 |
| manifest.sha256 | manifest.json 원본 바이트의 SHA-256 |
| issues.json | issueDataVersion, generatedAt, issues 공개 필드 |

UTF-8 JSON, 날짜는 ISO `YYYY-MM-DD`, 생성·출처 시각은 시간대 포함 ISO 형식입니다. 종류는 현재 `ECONOMIC_ISSUES`만 지원합니다. 식별자는 양수 BIGINT 범위 정수이고 묶음 안에서 중복되면 거절합니다. 자산군은 EQUITY/BOND/GOLD/CASH입니다. 코드가 발급한 이슈 식별자를 서비스가 임의 재발급하면 구간 조회와 버전 참조가 깨질 수 있으므로 안정적으로 보존해야 합니다.

`coverage.complete`는 현재 생성기에서 항상 false입니다. 제한된 기사 후보를 처리한 완료와 해당 기간 전체 뉴스 확보를 구분합니다. 게시 가능한 자료라는 검증 결과는 전체 기간 완전성이나 투자 원인 확정을 의미하지 않습니다.

기사 원문·증거 인용문·모델 원문·로컬 경로는 전달하지 않습니다. URL과 출처 식별자 등 공개 출처 정보만 남깁니다. 한국어 제목·사실, 날짜, 출처 참조, 공개 필드 목록을 검사합니다. SHA-256은 내용 변경 감지 수단이며 작성자 인증 수단은 아닙니다. 전송 주체 인증과 접근 권한은 인프라가 별도로 정해야 합니다.

## 생성·검증·재수신

저장소 루트에서:

```powershell
AI/.venv/Scripts/python.exe -m classet_data.delivery export-issues --draft AI/fixtures/handoff/draft-issues.json --destination AI/output/handoff --start 2025-09-01 --end 2025-09-03 --discovery SYNTHETIC_FIXTURE --synthetic
AI/.venv/Scripts/python.exe -m classet_data.delivery validate --bundle AI/output/handoff/fixture-handoff.v1 --allow-fixtures
AI/.venv/Scripts/python.exe -m classet_data.delivery receive-demo --bundle AI/output/handoff/fixture-handoff.v1 --destination AI/output/receiver --allow-fixtures
```

합성 파일은 `synthetic: true`와 SYNTHETIC_FIXTURE로 표시하며 운영 기본 검증에서 거절됩니다. 실데이터는 검증용 플래그를 사용하지 않습니다. 초안에 거절된 이슈가 있으면 묶음 전체 생성을 중단하므로 검토 후 명시적으로 입력을 정리해야 합니다.

파일 생성·수신은 staging에 작성하고 검증한 뒤 동일 파일시스템에서 디렉터리를 원자적으로 이동합니다. 버전별 잠금으로 동시 기록을 막습니다. 동일 버전·동일 바이트는 성공한 재시도로 처리하며, 다른 바이트는 IMMUTABLE_VERSION_CONFLICT로 거절합니다. 정상 예외는 임시 파일을 정리합니다. 프로세스 강제 종료로 남은 잠금은 실행 PID를 확인한 후 운영자가 정리해야 합니다.

## 서비스 반입기에서 추가할 작업

현재 `receive-demo`는 로컬 파일 검증만 합니다. 아래 DB 처리는 미구현이며 AI에서 DB로 직접 접속해 대신 처리하지 않습니다.

1. 인증된 전달 위치에서 묶음 수신 후 동일 스키마·체크섬·참조 검사. fixtures는 거절.
2. `(datasetKind, datasetVersion)` 고유 제약과 checksum을 가진 반입 이력 확인. 동일 내용 재시도는 중복 적재하지 않고, 내용 변경은 거절.
3. 한 DB 트랜잭션에서 버전별 이슈와 출처를 적재하고 건수·참조를 확인. 실패하면 전체 롤백하여 부분 공개 방지.
4. 적재 완료 버전만 활성화. 이전 결과의 issueDataVersion을 보존하고 이전 버전을 덮어쓰지 않음.
5. 별도 실패 이력·원인 코드·재시도 정책 기록. 활성화와 파일 수신 완료 상태를 구분.

제안 매핑: manifest → data_release/data_import_attempt, issues → economic_issue_snapshot 및 출처 구조. **테이블 이름과 JSONB/정규화 선택은 미확정**입니다. [API·ERD 검토](API_ERD_REVIEW.md)의 버전 고정 필드와 함께 백엔드 담당자가 새 Flyway 번호를 조율해야 합니다.

## 금융 데이터

이 버전은 금융 파일을 발행하지 않습니다. KRX 가격과 ECOS 관측값의 수집 성공만으로 총수익 버전을 발행하면 안 됩니다. 배당·분할 등 이벤트, 거래일·가격 품질, 상장/상폐 이력과 universeVersion을 검증한 후 금융 전달 스키마를 별도로 합의해야 합니다. 참고 계산 결과를 이 뉴스 반입 계약으로 활성화하는 경로는 없습니다.
