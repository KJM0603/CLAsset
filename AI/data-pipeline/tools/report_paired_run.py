"""1-3: turn a paired run directory into the plan's report (§2 figures, §5 rules enforced in code).

Reads ``sample-manifest.json``, ``old-system.json``, ``paired-run-result.json``
and ``gms-usage-ledger.json`` from ``--run-dir`` (the runner's output; the
manifest may live elsewhere, pass ``--manifest``). Optional ``--review`` points
at the adjudicated review CSV to add human error rates. Writes
``paired-report.md`` and ``paired-report.json``. No GMS, no network.
"""
from __future__ import annotations

import argparse
import csv
import json
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "news-pipeline"))

from classet_data import paired_validation as pv  # noqa: E402
from classet_data.news import purpose_totals  # noqa: E402
from classet_data.storage import write_json  # noqa: E402

PURPOSES = ("EXTRACT", "EXTRACT_RETRY", "REPAIR", "REVIEW", "TITLE_TRANSLATE", "TITLE_REVIEW")


def _load(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


def build_report(manifest: dict, old_system: dict, run: dict | None, ledger: dict | None, review_rows: list[dict] | None) -> dict:
    old_by_key = {r["storyKey"]: r for r in old_system["records"]}
    new_by_key = {s["storyKey"]: s for s in (run or {}).get("stories", [])} if run else {}
    calls = (ledger or {}).get("calls", [])
    report: dict = {"generatedAt": pv.utc_now(), "manifestSha256": manifest["manifestSha256"], "hasNewSystemRun": bool(run)}

    # 1. denominators (plan §2)
    fetched, candidates = manifest["populationSize"], manifest["candidateCount"]
    report["fetchRate"] = {"fetched": fetched, "candidates": candidates, "rate": round(fetched / candidates, 4) if candidates else None}

    pilot = [s for s in manifest["randomSample"] if s["tier"] == "PILOT"]
    pilot_keys = [s["storyKey"] for s in pilot]
    if run:
        ran = [new_by_key[k] for k in pilot_keys if k in new_by_key and new_by_key[k].get("status") not in {None, "SKIPPED"}]
        pending = [k for k in pilot_keys if k not in new_by_key or new_by_key[k].get("status") == "SKIPPED"]
        published = sum(1 for s in ran if s.get("publishedCount", 0) > 0)
        random_cost = sum((c.get("estimatedCredits") or 0.0) for c in calls if c.get("storyKey") in set(pilot_keys) and not c.get("cacheHit"))
        if ran:
            report["conditionalPublishRate"] = pv.publish_rate_block(published, len(ran), random_cost, censored_pending=len(pending))
            rate = report["conditionalPublishRate"]["rate"]
            report["overallPublishRate"] = {"value": round(report["fetchRate"]["rate"] * rate, 4) if report["fetchRate"]["rate"] is not None else None,
                                            "note": "원문 확보율 × 원문 확보 후 게시율; 구간은 p1의 구간을 그대로 본다"}
        else:
            report["conditionalPublishRate"] = {"n": 0, "note": "무작위 표본 실행 없음"}
        # 2. costs by purpose (code purpose names)
        totals = purpose_totals(calls)
        report["costByPurpose"] = {p: totals.get(p, {"calls": 0, "cacheHits": 0, "estimatedCredits": 0.0, "usageUnknown": 0}) for p in PURPOSES}
        report["costByPurpose"]["_unexpected"] = {p: v for p, v in totals.items() if p not in PURPOSES}
        stratified_only = {s["storyKey"] for s in new_by_key.values() if s.get("inStratified") and not s.get("inRandom")}
        report["diagnosticCost"] = round(sum((c.get("estimatedCredits") or 0.0) for c in calls if c.get("storyKey") in stratified_only and not c.get("cacheHit")), 2)
        report["usageUnknownCalls"] = sum(1 for c in calls if c.get("usageUnknown") and not c.get("cacheHit"))
        # 3. repair / provider failure rates
        decisions = [s.get("decision") for s in new_by_key.values() if s.get("decision")]
        date_repairs = sum(1 for d in decisions if any(str(e).startswith("EVENT_DATE_MISSING") for e in d.get("firstPassErrors", [])))
        report["dateRepair"] = {"stories": len(decisions), "eventDateMissingFirstPass": date_repairs,
                                "share": round(date_repairs / len(decisions), 4) if decisions else None}
        report["providerFailures"] = {code: sum(1 for c in calls if c.get("code") == code) for code in sorted({c.get("code") for c in calls if c.get("code")})}
        # 4. transition matrix and old-published preservation
        pairs = []
        for key, new in new_by_key.items():
            old = old_by_key.get(key, {})
            new_decision = (new.get("decision") or {}).get("decision") or ("CONTRACT_INVALID" if new.get("decision") else new.get("status"))
            pairs.append((old.get("decision") or ("CONTRACT_INVALID" if old.get("errors") else old.get("recordedOutcome")), new_decision))
        report["transition"] = pv.transition_matrix(pairs)
        preserved = total_pub = 0
        for s in manifest["stratified"]["published"]:
            new = new_by_key.get(s["storyKey"])
            if not new or new.get("status") == "SKIPPED":
                continue
            total_pub += 1
            if ((new.get("decision") or {}).get("decision")) in {"PUBLISH_CANDIDATE", "NEEDS_REVIEW"}:
                preserved += 1
        report["oldPublishedPreservation"] = {"preserved": preserved, "evaluated": total_pub, "of": len(manifest["stratified"]["published"]),
                                              "note": "사람 검토 전 값. 최종 분모는 검토에서 구 시스템이 맞았던 건만"}
        new_decisions = [((s.get("decision") or {}).get("decision")) for s in ran]
        report["randomDecisionCounts"] = {d: new_decisions.count(d) for d in sorted({str(x) for x in new_decisions})}
        report["stopped"] = run.get("stopped")
    else:
        report["oldSystemOnly"] = {"decisions": pv.transition_matrix([(r.get("decision") or ("CONTRACT_INVALID" if r.get("errors") else None), None) for r in old_system["records"]])}

    if review_rows:
        report["humanReview"] = summarize_review(review_rows)
    return report


def summarize_review(rows: list[dict]) -> dict:
    """Error rates per system from the adjudicated sheet (final columns), plus reviewer disagreement."""
    out: dict = {}
    for system in ("old", "new"):
        judged = [r for r in rows if r.get(f"final_{system}_severe") in {"Y", "N"}]
        out[system] = {"judged": len(judged),
                       "severeErrors": sum(1 for r in judged if r.get(f"final_{system}_severe") == "Y"),
                       **{kind: sum(1 for r in judged if r.get(f"final_{system}_{kind}Error") == "Y") for kind in ("fact", "date", "type", "relevance")}}
        if judged:
            out[system]["severeErrorRate"] = round(out[system]["severeErrors"] / len(judged), 4)
    disagreements = sum(1 for r in rows if r.get("adjudicated") == "Y")
    out["adjudicatedPairs"] = disagreements
    out["disagreementRate"] = round(disagreements / len(rows), 4) if rows else None
    return out


def render_markdown(report: dict) -> str:
    lines = [f"# 짝비교 판독 — manifest {report['manifestSha256'][:12]}", "", f"생성 {report['generatedAt']}", ""]
    fr = report["fetchRate"]
    lines += ["## 1. 분모", "", "| 비율 | 값 |", "| --- | --- |",
              f"| 원문 확보율 | {fr['fetched']}/{fr['candidates']} = {fr['rate']:.1%} |" if fr["rate"] is not None else "| 원문 확보율 | 미확인 |"]
    if report.get("hasNewSystemRun"):
        c = report["conditionalPublishRate"]
        if c.get("n"):
            lo, hi = c["ci95"]
            censored = f" (검열: 미완료 {c['pendingCompletion']}건)" if c["censored"] else ""
            lines.append(f"| 원문 확보 후 게시율 p₁ | {c['published']}/{c['n']} = {c['rate']:.1%}, 95% 구간 {lo:.1%}~{hi:.1%}{censored} |")
            ov = report.get("overallPublishRate", {}).get("value")
            lines.append(f"| 전체 후보 기준 게시율 | {ov:.2%} (원문 확보율 × p₁) |" if ov is not None else "| 전체 후보 기준 게시율 | 미확인 |")
            lines += ["", "## 2. 비용 (추정, 대시보드 대조 전)", "", f"- 무작위 표본 시도당 비용 C: {c['costPerAttempt']} 크레딧 (총 {c['costTotal']}, n={c['n']})",
                      f"- 게시당 비용 C/p₁: {c['costPerPublished']}"]
            if c["costPerPublished"] == "산출 불가" and c.get("optimisticFloorNotCostPerPublished") is not None:
                lines.append(f"- 참고용 낙관적 하한(총비용 ÷ p₁ 95% 상한, 게시당 비용이 아님): {c['optimisticFloorNotCostPerPublished']}")
        else:
            lines += ["", "무작위 표본 실행 없음"]
        lines += ["", "| purpose | 호출 | 캐시 적중 | 추정 크레딧 | 사용량 미확인 |", "| --- | ---: | ---: | ---: | ---: |"]
        for p, v in report["costByPurpose"].items():
            if p == "_unexpected":
                continue
            lines.append(f"| {p} | {v['calls']} | {v['cacheHits']} | {v['estimatedCredits']} | {v['usageUnknown']} |")
        lines += [f"", f"- 진단(층화 전용) 비용: {report['diagnosticCost']} 크레딧 (p₁·C에 포함하지 않음)",
                  f"- 사용량 미확인 호출: {report['usageUnknownCalls']}건 (예약 최대치로 계상)", ""]
        dr = report["dateRepair"]
        lines += ["## 3. 수선·실패", "", f"- 날짜 수선(`EVENT_DATE_MISSING` 1차 오류): {dr['eventDateMissingFirstPass']}/{dr['stories']}" + (f" = {dr['share']:.1%}" if dr["share"] is not None else ""),
                  f"- 제공자 실패 코드: {report['providerFailures'] or '없음'}", f"- 중단: {report.get('stopped') or '없음'}", ""]
        lines += ["## 4. 전이표 (구 시스템 → 신 시스템)", "", "| 구 \\ 신 | " + " | ".join(sorted({k for row in report["transition"].values() for k in row})) + " |"]
        cols = sorted({k for row in report["transition"].values() for k in row})
        lines.append("| --- | " + " | ".join("---:" for _ in cols) + " |")
        for old, row in report["transition"].items():
            lines.append(f"| {old} | " + " | ".join(str(row.get(c, 0)) for c in cols) + " |")
        pres = report["oldPublishedPreservation"]
        lines += ["", f"구 시스템 게시층 보존(사람 검토 전): {pres['preserved']}/{pres['evaluated']} (층 크기 {pres['of']})", "",
                  f"무작위 표본 신 시스템 판정 분포: {report['randomDecisionCounts']}", ""]
    else:
        lines += ["", "## 신 시스템 실행 전 — 구 시스템 재평가만", "", f"{report['oldSystemOnly']['decisions']}", ""]
    if report.get("humanReview"):
        hr = report["humanReview"]
        lines += ["## 5. 사람 검토 (조정 후)", "", "| 시스템 | 검토 쌍 | 중대 오류 | 사실 | 날짜 | 유형 | 관련성 |", "| --- | ---: | ---: | ---: | ---: | ---: | ---: |"]
        for system in ("old", "new"):
            v = hr[system]
            lines.append(f"| {system} | {v['judged']} | {v['severeErrors']} | {v['fact']} | {v['date']} | {v['type']} | {v['relevance']} |")
        lines += ["", f"검토자 불일치(조정 필요) {hr['adjudicatedPairs']}쌍, 불일치율 {hr['disagreementRate']}", ""]
    lines += ["---", "규칙: 게시율은 k/n과 95% Clopper-Pearson 구간, 게시 0건이면 게시당 비용은 산출 불가, 비용은 코드 purpose명으로 분해, 층화 비용은 별도, 한도 중단 시 검열 표기."]
    return "\n".join(lines) + "\n"


def _utf8_stdout() -> None:
    """Windows consoles default to cp949; the tools print Korean and box characters."""
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    except (AttributeError, ValueError):
        pass


def main(argv: list[str] | None = None) -> int:
    _utf8_stdout()
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--run-dir", type=Path, required=True)
    parser.add_argument("--manifest", type=Path, help="Defaults to <run-dir>/sample-manifest.json")
    parser.add_argument("--review", type=Path, help="Adjudicated review CSV (final_* columns)")
    args = parser.parse_args(argv)
    manifest = _load(args.manifest or (args.run_dir / "sample-manifest.json"))
    old_system = _load(args.run_dir / "old-system.json")
    run_path, ledger_path = args.run_dir / "paired-run-result.json", args.run_dir / "gms-usage-ledger.json"
    run = _load(run_path) if run_path.exists() else None
    ledger = _load(ledger_path) if ledger_path.exists() else None
    review_rows = None
    if args.review and args.review.exists():
        with args.review.open(encoding="utf-8-sig", newline="") as handle:
            review_rows = list(csv.DictReader(handle))
    report = build_report(manifest, old_system, run, ledger, review_rows)
    write_json(args.run_dir / "paired-report.json", report)
    (args.run_dir / "paired-report.md").write_text(render_markdown(report), encoding="utf-8")
    print(render_markdown(report))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
