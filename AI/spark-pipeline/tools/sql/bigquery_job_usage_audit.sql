-- A4: BigQuery usage audit for one project (run once per project, region US).
-- Read-only metadata query on INFORMATION_SCHEMA.JOBS; it does not scan GDELT.
-- Replace <PROJECT_ID>. Access may be limited to the caller's own jobs; if so,
-- report the result as a personal subtotal, not the project total.
--
-- Rules applied here (see plan §8.3 A4):
--   * parent SCRIPT jobs are excluded so child jobs are not double counted;
--   * cache hits and failed jobs are listed separately;
--   * dry runs never appear in JOBS, so they are not mixed into spend.
DECLARE since TIMESTAMP DEFAULT TIMESTAMP('2026-09-14 00:00:00+09');

WITH jobs AS (
  SELECT
    job_id, creation_time, user_email, statement_type, job_type, state,
    error_result.reason AS error_reason, cache_hit, parent_job_id,
    total_bytes_processed, total_bytes_billed, total_slot_ms,
    destination_table.dataset_id AS dest_dataset,
    REGEXP_CONTAINS(IFNULL(query, ''), r'gdeltv2\.gkg') AS touches_gdelt
  FROM `<PROJECT_ID>`.`region-us`.INFORMATION_SCHEMA.JOBS
  WHERE creation_time >= since
    AND job_type = 'QUERY'
    AND (statement_type IS NULL OR statement_type != 'SCRIPT')
)
SELECT
  'per_job' AS row_kind, job_id, FORMAT_TIMESTAMP('%Y-%m-%d %H:%M:%S', creation_time, 'Asia/Seoul') AS created_kst,
  statement_type, state, error_reason, cache_hit, parent_job_id, touches_gdelt,
  total_bytes_processed, total_bytes_billed, ROUND(total_bytes_billed / POW(1024, 3), 3) AS gib_billed, total_slot_ms
FROM jobs
UNION ALL
SELECT
  'total' AS row_kind, NULL, NULL,
  CONCAT('jobs=', CAST(COUNT(*) AS STRING), ' cache_hits=', CAST(COUNTIF(cache_hit) AS STRING),
         ' failed=', CAST(COUNTIF(state = 'DONE' AND error_reason IS NOT NULL) AS STRING),
         ' gdelt=', CAST(COUNTIF(touches_gdelt) AS STRING)),
  NULL, NULL, NULL, NULL, NULL,
  SUM(total_bytes_processed), SUM(total_bytes_billed), ROUND(SUM(total_bytes_billed) / POW(1024, 3), 3), SUM(total_slot_ms)
FROM jobs
ORDER BY row_kind DESC, created_kst;
