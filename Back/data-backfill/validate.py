"""적재 검증 — 계산 정책 v1.1 §8 인수 조건 5개.

1. 수정주가 스모크: 삼성전자 2018-05 분할 경계 수익률 ±15% 이내
2. 캘린더 정렬: 시리즈별 연속 결측 run > 한도(5거래일) 목록
3. 경계: 시리즈별 data_start / data_end 기록, 지원 시작·종료 커버 플래그
4. 값: 0·음수 없음 (dict라 중복은 구조상 불가)
5. 일간 ±30% 초과 변동 목록 (분할 미조정 탐지)

추가: 계약 파일 완결성 — cash_rate 가 비면 오류. 가격 3종은 매 실행 다시 쓰이지만
현금 금리는 ECOS 를 건너뛰면 없을 수 있고, 없는 채로 적재되면 현금 이자가 0이 된다.
"""
from dataclasses import dataclass, field

import config


@dataclass
class Report:
    errors: list[str] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)
    lines: list[str] = field(default_factory=list)  # 마크다운 본문

    def error(self, msg: str):
        self.errors.append(msg)

    def warn(self, msg: str):
        self.warnings.append(msg)


def run(prices: dict[str, dict[str, float]], calendar: list[str], support_start: str,
        collection_problems: list[str] | None = None,
        cash_rates: dict[str, float] | None = None) -> Report:
    rep = Report()
    for p in collection_problems or []:
        rep.warn("(수집) " + p)
    rep.lines.append("# 백필 검증 리포트\n")
    rep.lines.append(f"- 캘린더(KRX 거래일): {len(calendar)}일, {calendar[0]} ~ {calendar[-1]}")
    rep.lines.append(f"- 시리즈 수: {len(prices)}")
    cash_rates = cash_rates or {}
    if cash_rates:
        rep.lines.append(f"- 현금 금리(cash_rate): {len(cash_rates)}행\n")
    else:
        rep.error("cash_rate 누락: 계약 파일 4종 중 현금 금리가 없음 — "
                  "ECOS 키로 수집해야 적재 가능 (--ecos-key 또는 ECOS_API_KEY)")
        rep.lines.append("- 현금 금리(cash_rate): ❌ 없음\n")

    _split_smoke(prices, rep)

    detail_all = len(prices) <= 40  # 대량 유니버스에서는 문제 시리즈만 표로 남긴다
    rep.lines.append("\n## 시리즈별 요약\n")
    if not detail_all:
        rep.lines.append(f"시리즈가 {len(prices)}개이므로 **주의가 필요한 시리즈만** 표에 싣는다. "
                         "지원 시작일 미커버는 정상 상태(해당 시작일 이후로만 선택 가능)이며 개별 표기는 생략한다.\n")
    rep.lines.append("| asset_id | 행수 | data_start | data_end | 지원시작 커버 | 끝단 커버 | 비고 |")
    rep.lines.append("| --- | ---: | --- | --- | --- | --- | --- |")
    last_cal = calendar[-1]
    stat = {"total": len(prices), "full": 0, "late": 0, "shortEnd": 0, "gaps": 0, "jumps": 0, "empty": 0}
    for asset_id, series in sorted(prices.items()):
        if not series:
            rep.error(f"{asset_id}: 시계열이 비어 있음")
            rep.lines.append(f"| {asset_id} | 0 | - | - | - | - | ❌ 비어 있음 |")
            stat["empty"] += 1
            continue
        dates = sorted(series)
        data_start, data_end = dates[0], dates[-1]
        notes = []

        nonpos = [(d, v) for d, v in series.items() if v <= 0]
        if nonpos:
            rep.error(f"{asset_id}: 0 이하 값 {len(nonpos)}건 (예: {nonpos[0]})")
            notes.append(f"0이하 {len(nonpos)}건")

        jumps = _daily_jumps(series, dates)
        if jumps:
            stat["jumps"] += 1
            rep.warn(f"{asset_id}: 일간 ±{config.JUMP_THRESHOLD:.0%} 초과 변동 {len(jumps)}건 "
                     f"(예: {', '.join(f'{d}({r:+.0%})' for d, r in jumps[:3])}) — 분할 미조정 의심")
            notes.append(f"±30%점프 {len(jumps)}건")

        gaps = _gap_runs(series, calendar, data_start, data_end)
        long_gaps = [g for g in gaps if g[2] > config.FFILL_LIMIT_DAYS]
        if long_gaps:
            stat["gaps"] += 1
            rep.warn(f"{asset_id}: 연속 결측 {config.FFILL_LIMIT_DAYS}거래일 초과 {len(long_gaps)}구간 "
                     f"(예: {long_gaps[0][0]}~{long_gaps[0][1]}) — 해당 기간 실행 차단됨")
            notes.append(f"장기결측 {len(long_gaps)}구간")

        late = data_start > support_start
        covers_start = "✅" if not late else f"— {data_start}"
        if late:
            stat["late"] += 1
        else:
            stat["full"] += 1
        covers_end = "✅" if data_end >= last_cal else f"⚠️ {data_end}"
        if data_end < last_cal:
            stat["shortEnd"] += 1
            notes.append("끝단 미커버")

        if detail_all or notes:
            rep.lines.append(
                f"| {asset_id} | {len(series)} | {data_start} | {data_end} | {covers_start} | {covers_end} | {'; '.join(notes) or '정상'} |"
            )

    if not detail_all:
        rep.lines.append("\n### 유니버스 통계\n")
        rep.lines.append(f"- 전체 시리즈: **{stat['total']}개**")
        rep.lines.append(f"- 지원 시작일({support_start})부터 전 구간 사용 가능: **{stat['full']}개**")
        rep.lines.append(f"- 이후 상장·데이터 시작(해당 시작일부터만 선택 가능): {stat['late']}개")
        rep.lines.append(f"- 끝단(최근) 데이터 부족: {stat['shortEnd']}개")
        rep.lines.append(f"- 장기 결측 보유: {stat['gaps']}개 · ±30% 점프 보유: {stat['jumps']}개 · 빈 시리즈: {stat['empty']}개")

    rep.lines.append("\n## 판정\n")
    rep.lines.append(f"- 오류(적재 불가): {len(rep.errors)}건")
    for e in rep.errors:
        rep.lines.append(f"  - ❌ {e}")
    rep.lines.append(f"- 경고(확인 필요): {len(rep.warnings)}건")
    for w in rep.warnings[:80]:
        rep.lines.append(f"  - ⚠️ {w}")
    if len(rep.warnings) > 80:
        rep.lines.append(f"  - … 외 {len(rep.warnings) - 80}건")
    return rep


def _split_smoke(prices: dict[str, dict[str, float]], rep: Report):
    cfg = config.SPLIT_SMOKE
    series = prices.get(cfg["symbol"], {})
    before, after = series.get(cfg["before"]), series.get(cfg["after"])
    rep.lines.append("## 수정주가 스모크 (삼성전자 50:1 분할)\n")
    if before is None or after is None:
        rep.error(f"분할 스모크 실패: {cfg['symbol']}의 {cfg['before']} 또는 {cfg['after']} 가격 없음")
        rep.lines.append("- ❌ 경계 가격을 찾지 못함")
        return
    ret = after / before - 1.0
    if abs(ret) <= cfg["max_abs_return"]:
        rep.lines.append(f"- ✅ {cfg['before']} {before:,.0f} → {cfg['after']} {after:,.0f} (수익률 {ret:+.2%}) — 분할 조정 반영 확인")
    else:
        rep.error(f"분할 스모크 실패: 경계 수익률 {ret:+.1%} — 수정주가 미반영 의심")
        rep.lines.append(f"- ❌ 경계 수익률 {ret:+.1%} — 수정주가 미반영 의심")


def _daily_jumps(series: dict[str, float], dates: list[str]) -> list[tuple[str, float]]:
    out = []
    for prev, cur in zip(dates, dates[1:]):
        r = series[cur] / series[prev] - 1.0
        if abs(r) > config.JUMP_THRESHOLD:
            out.append((cur, r))
    return out


def _gap_runs(series: dict[str, float], calendar: list[str], data_start: str, data_end: str) -> list[tuple[str, str, int]]:
    runs = []
    run_start = None
    run_len = 0
    for d in calendar:
        if d < data_start or d > data_end:
            continue
        if d in series:
            if run_len:
                runs.append((run_start, prev_d, run_len))
            run_len = 0
            run_start = None
        else:
            if run_len == 0:
                run_start = d
            run_len += 1
        prev_d = d
    if run_len:
        runs.append((run_start, prev_d, run_len))
    return runs
