# 오늘 완료용 end-to-end 서버 요청 — 2026-09-16

아래 내용을 서버·백엔드 담당자에게 ZIP과 함께 전달한다. 운영 `ACTIVE`는 변경하지 않는다.

---

**[긴급 검증] BigQuery→Spark→v2.9 실데이터 2건 importer → API → 화면 확인 요청**

KST 2024-12-03 BigQuery 상세 export를 HDFS에 적재해 Spark로 만든 실제 후보 중
기존 순위 상위 20건을 `gpt-5-nano`, reasoning `low`, completion cap 4000으로 처리했습니다.
GMS 23회, 대시보드 실청구 140.3575크레딧으로 완료됐고 게시 가능한 v2.9 이슈 2건을 확보했습니다.
특정 사건명 예외나 수동 후보 교체는 하지 않았습니다.

전달 파일:

- `e2e-bq-v29-20260916-handoff.zip`
- ZIP SHA-256: `103003641268f68de4fbf4b455b829826edff881626618852952ea85ebdc9373`
- datasetVersion: `e2e-bq-v29-20260916`
- issueId: `4316249526294469`, `4453699918433164`
- AI delivery 검증: `VALID`, rowCount 2, synthetic=false

요청 순서:

1. ZIP 해시를 확인하고 압축을 풉니다. 묶음 디렉터리 바로 아래에는
   `manifest.json`, `manifest.sha256`, `issues.json` 세 파일만 있어야 합니다.
2. 운영 서비스와 분리된 실행으로 **반입만** 합니다. `ACTIVE` 전환 옵션은 붙이지 않습니다.

```bash
java -jar app.jar \
  --spring.profiles.active=prod,issue-import \
  --issue-import.path=/data/issues/e2e-bq-v29-20260916
```

3. exit code 0과 로그의 `IMPORTED` 또는 동일 묶음 재실행 시 `NOOP`를 확인합니다.
4. API에서 버전을 명시해 조회합니다. 인증·호스트는 현재 검증 환경 값을 사용합니다.

```text
GET /api/issues/4316249526294469?issueDataVersion=e2e-bq-v29-20260916
GET /api/issues/4453699918433164?issueDataVersion=e2e-bq-v29-20260916
```

5. 각 응답의 사건일 `2024-12-03`, extractorVersion `v2.9-pipeline.2`,
   semanticReviewPassed `true`를 확인합니다.
6. 로그인된 검증 화면에서 아래 상세 경로를 열어 제목·사실·영향 경로가 표시되는지 확인합니다.
   `<portfolioId>`는 접근 가능한 기존 검증 포트폴리오 ID를 사용합니다.

```text
/rehearsal/result/<portfolioId>/issues/4316249526294469?issueDataVersion=e2e-bq-v29-20260916
/rehearsal/result/<portfolioId>/issues/4453699918433164?issueDataVersion=e2e-bq-v29-20260916
```

7. 결과로 다음을 회신해 주세요.

- importer exit code와 outcome (`IMPORTED`/`NOOP`/실패 코드)
- API HTTP status와 `issueDataVersion`, `issueId`, 제목
- 화면 노출 성공 여부와 스크린샷
- 시작·종료 시각

금지 사항:

- `--issue-import.activate-after-import=true` 사용 금지
- `--issue-import.activate-version=...` 사용 금지
- 기존 `ACTIVE` 변경 금지
- GMS 재호출 금지

---

## 이번 요청이 증명하는 범위

이 요청은 v2.9의 실제 비합성 handoff가 Backend importer, 버전 명시 API, Front 상세 화면까지
도달하는지를 확인한다. 11년 품질·전체 coverage·운영 활성화를 승인하는 요청은 아니다.
이는 버전을 명시한 **이슈 상세 화면** 노출 검증이다. 기존 백테스트 결과의 구간별 뉴스 목록에
이 두 건이 자동으로 나오는지는 증명하지 않는다. 그 검증은 분리된 검증 환경에서 이 버전을 ACTIVE로 올리고
새 백테스트 결과에 버전을 고정하는 별도 2차 검증이다. 운영 ACTIVE를 바꾸어서 확인하지 않는다.

---

## 이 실행으로 합칠 실측치

아래는 모두 같은 KST 2024-12-03 상세 export와 그 파생물을 사용한다. 새로 재실행하지 않고
이미 남은 작업 메타데이터·원장·서버 로그와 이번 importer/API/화면 로그를 하나의 실행표로 합친다.

| 단계 | 실측 | 비용 표기 |
|---|---:|---|
| BigQuery 하루 상세 조회 | 8.297초, 11,791행, 처리/청구 각 2.05GB(UI 반올림) | GMS 크레딧이 아님. 무료 월 할당/체험 크레딧 차감 여부는 GCP 청구 콘솔에서 별도 확인 |
| HDFS 업로드 | 2.42초 | 서버 자원, BigQuery/GMS 차감 없음 |
| Spark/YARN CLI | 88초, application SUCCEEDED | 11,791 raw → 11,773 dedup → 1,714 candidate → 1,239 cluster |
| 원문 수집+GMS+delivery | 265.7초 | 23호출, prompt 95,251 / completion 23,183 / cached 73,088, **대시보드 실청구 140.3575크레딧** |
| AI 결과 | 2건 PUBLISHED, handoff VALID | 게시 1건당 실청구 70.17875크레딧(이 표본만의 값) |
| Backend importer → API → Front | **이번 서버 회신으로 채움** | GMS 재호출 0, BigQuery 재조회 0 |

GMS 대시보드 확인 완료: 2026-09-16 16:04:18~16:08:13 KST의 `gpt-5-nano` 23건 합계가
**140.3575크레딧**으로 원장 환산값과 정확히 일치했다. 23회 응답 시간 합계는 180.265초,
평균 7.838초, 최소 1.460초, 최대 14.867초였다. 첫 호출~마지막 호출 시작 시각 간격은 235초이고,
원문 수집·후처리까지 포함한 전체 AI 단계는 265.7초였다. 대시보드 24번(16:00:38) 이전은
다른 실험이므로 이 합계에 포함하지 않았다.

## 완료 판정

다음 네 줄이 모두 채워져야 오늘의 end-to-end 검증을 완료로 판정한다.

1. importer `IMPORTED` 또는 재실행 `NOOP`, 소요 시간
2. 두 issueId의 버전 명시 API 200, 소요 시간
3. 두 상세 화면에 제목·사실·영향 경로 노출, 스크린샷
4. GMS 대시보드 23건의 실제 차감 합계 — **완료: 140.3575크레딧**

전체 소요 시간은 `8.297초 + 전체 export/전송 시간 + 2.42초 + 88초 + 265.7초 + importer/API/화면 확인 시간`으로
기록한다. 기존 REST export/로컬 전송 개별 시간은 당시 재지 않았으므로 임의로 0으로 두지 않고 `미측정`으로 남긴다.
