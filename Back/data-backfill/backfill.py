"""클라셋 가격 데이터 백필 — 계산 정책 v1.1 §8 데이터 계약 산출.

수집 → 정규화 → 검증 → CSV 산출 (+버전 스탬프). 지원 기간 끝이 과거 고정이라 1회 실행으로 끝난다.

사용:
    python backfill.py                       # 전체 (ECOS 키 없으면 현금 금리만 건너뜀)
    python backfill.py --only stocks,ktb     # 일부 소스만
    python backfill.py --gold-csv 금시세.csv  # 금 API 차단 시 수동 CSV 투입
    ECOS_API_KEY=... python backfill.py      # 또는 --ecos-key

산출물 (out/):
    asset_master.csv / daily_price.csv / trading_calendar.csv / cash_rate.csv
    validation_report.md / version.json
"""
import argparse
import csv
import datetime as dt
import json
import os
import sys
import time
from pathlib import Path

import config
import validate
from collectors import cd_rate, gold, ktb_index, listing, stocks


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", default="out")
    parser.add_argument("--only", help="stocks,ktb,gold,ecos 중 쉼표 구분 (기본: 전부)")
    parser.add_argument("--skip-ecos", action="store_true")
    parser.add_argument("--gold-csv", help="KRX 금시장 수동 다운로드 CSV 경로 (API 차단 시)")
    parser.add_argument("--ecos-key", default=os.environ.get("ECOS_API_KEY", ""))
    parser.add_argument("--max-stocks", type=int, help="단일종목 수 제한 (테스트용)")
    parser.add_argument("--max-etfs", type=int, help="ETF 수 제한 (테스트용)")
    args = parser.parse_args()
    if args.max_stocks is not None:
        config.MAX_STOCKS = args.max_stocks
    if args.max_etfs is not None:
        config.MAX_ETFS = args.max_etfs

    targets = set(args.only.split(",")) if args.only else {"stocks", "ktb", "gold", "ecos"}
    outdir = Path(args.out)
    outdir.mkdir(parents=True, exist_ok=True)

    # 부분 실행(--only) 병합: 기존 산출물을 베이스라인으로 로드하고, 이번에 수집한 시리즈만 덮어쓴다
    prices, meta, rates = _load_existing(outdir)
    if prices:
        print(f"[baseline] 기존 산출물 로드: 시리즈 {len(prices)}개")
    problems: list[str] = []

    # ── 1. 주식·ETF (FDR 수정주가, 유니버스는 동적 조회) ────────
    if "stocks" in targets:
        print("[universe] 종목 목록 조회 중 (KIND 코스피 + FDR 주식형 ETF) ...", flush=True)
        etf_list = listing.equity_etfs()
        stock_list = listing.kospi_stocks()
        if config.MAX_ETFS:
            etf_list = etf_list[:config.MAX_ETFS]
        if config.MAX_STOCKS:
            stock_list = stock_list[:config.MAX_STOCKS]
        print(f"[universe] ETF {len(etf_list)}종 · 단일종목 {len(stock_list)}종", flush=True)

        assets = [("ETF", a) for a in etf_list] + [("STOCK", a) for a in stock_list]
        empty = 0
        for i, (typ, a) in enumerate(assets, 1):
            if i % 50 == 0 or i == 1:
                print(f"[stocks {i}/{len(assets)}] {a['code']} {a['name']} ...", flush=True)
            try:
                series = stocks.fetch(a["code"], config.COLLECT_START, config.SUPPORT_END)
            except Exception as e:  # noqa: BLE001 — 개별 종목 실패는 기록 후 계속
                problems.append(f"{a['code']} {a['name']}: 수집 실패 — {e}")
                series = {}
            if not series:
                empty += 1
                continue  # 데이터 없는 종목은 유니버스에서 제외
            prices[a["code"]] = series
            meta[a["code"]] = {"type": typ, "name": a["name"], "symbol": a["code"],
                               "listedDate": a.get("listedDate", ""), "description": a.get("description", "")}
        if empty:
            problems.append(f"데이터를 받지 못해 제외한 종목 {empty}건 (신규 상장·거래 중단 등)")

    # ── 2. 채권 = KRX KTB 지수 총수익 ──────────────────────────
    if "ktb" in targets:
        print("[ktb] KRX KTB 지수(총수익) ...", flush=True)
        try:
            series = ktb_index.fetch(config.COLLECT_START, config.SUPPORT_END)
        except Exception as e:  # noqa: BLE001
            problems.append(f"BOND_REP(KTB 지수): 수집 실패 — {e}")
            series = {}
        prices[config.BOND_REP_ID] = series
        meta[config.BOND_REP_ID] = {"type": "BOND_REP", "name": "KRX KTB 지수(총수익)", "symbol": "KTB-TR"}

    # ── 3. 금 = KRX 금시장 원/g ───────────────────────────────
    if "gold" in targets:
        print("[gold] KRX 금시장 금 99.99K 1kg ...", flush=True)
        series = {}
        if args.gold_csv:
            series = gold.from_path(args.gold_csv)
            print(f"  (수동 CSV에서 {len(series)}행)")
        else:
            try:
                series = gold.fetch(config.COLLECT_START, config.SUPPORT_END)
            except gold.GoldSourceError as e:
                seed = Path(config.GOLD_SEED_CSV)
                if seed.exists():
                    series = gold.from_path(str(seed))
                    print(f"  (API 차단 → 시드 {seed}에서 {len(series)}행)")
                else:
                    problems.append(f"GOLD_REP: {e}")
        prices[config.GOLD_REP_ID] = series
        meta[config.GOLD_REP_ID] = {"type": "GOLD_REP", "name": "KRX 금현물 99.99K 1kg (원/g)", "symbol": "KRX-GOLD-1KG"}

    # ── 4. 현금 금리 = ECOS CD91 ──────────────────────────────
    if "ecos" in targets and not args.skip_ecos:
        if args.ecos_key:
            print("[ecos] CD(91일) 금리 ...", flush=True)
            try:
                rates, item_name = cd_rate.fetch(args.ecos_key, config.COLLECT_START, config.SUPPORT_END)
                print(f"  항목: {item_name}, {len(rates)}행")
            except Exception as e:  # noqa: BLE001
                problems.append(f"cash_rate(ECOS): 수집 실패 — {e}")
        else:
            problems.append("cash_rate: ECOS_API_KEY 미설정 — 건너뜀 (키 발급: https://ecos.bok.or.kr → Open API)")

    # ── 4.5 자동 품질 게이트 (계산 정책 §7: 검증 통과 종목만 노출) ──
    # 가격제한폭(±30%)을 크게 넘는 일간 점프는 액면병합·감자 등이 수정주가에 반영되지 않은
    # 신호다. 이런 시계열로 계산하면 결과가 통째로 틀리므로 유니버스에서 제외한다.
    dropped = []
    for asset_id in list(prices):
        if asset_id in (config.BOND_REP_ID, config.GOLD_REP_ID):
            continue
        series = prices[asset_id]
        dates = sorted(series)
        for prev, cur in zip(dates, dates[1:]):
            if series[prev] > 0 and abs(series[cur] / series[prev] - 1.0) > config.JUMP_THRESHOLD:
                dropped.append((asset_id, meta.get(asset_id, {}).get("name", ""), cur))
                del prices[asset_id]
                meta.pop(asset_id, None)
                break
    if dropped:
        names = ", ".join(f"{c}({n})" for c, n, _ in dropped[:10])
        problems.append(f"품질 게이트로 제외한 종목 {len(dropped)}건 — 분할·병합 미조정 의심: {names}")
        print(f"[quality] 제외 {len(dropped)}종: {names}", flush=True)

    # ── 5. 캘린더 유도 + 산출 ─────────────────────────────────
    for required in (config.BOND_REP_ID, config.GOLD_REP_ID):
        prices.setdefault(required, {})  # 비어 있으면 검증 리포트에 오류로 드러나게 유지
    basis = prices.get(config.CALENDAR_BASIS_SYMBOL, {})
    if not basis:
        print("오류: 캘린더 기준 시리즈(%s)가 비어 있어 산출을 진행할 수 없습니다." % config.CALENDAR_BASIS_SYMBOL)
        for p in problems:
            print(" -", p)
        return 1
    calendar = sorted(basis)

    _write_csv(outdir / "trading_calendar.csv", ["date"], [[d] for d in calendar])
    _write_csv(
        outdir / "daily_price.csv",
        ["asset_id", "date", "close_adj"],
        [[aid, d, f"{v:.6f}"] for aid, series in sorted(prices.items()) for d, v in sorted(series.items())],
    )
    master_rows = []
    for asset_id in sorted(prices):
        m = meta.get(asset_id, {"type": "", "name": asset_id, "symbol": asset_id})
        dates = sorted(prices[asset_id])
        master_rows.append([asset_id, m["type"], m["name"], m["symbol"],
                            m.get("listedDate", ""), m.get("description", ""),
                            dates[0] if dates else "", dates[-1] if dates else ""])
    _write_csv(
        outdir / "asset_master.csv",
        ["asset_id", "type", "name", "symbol", "listed_date", "description", "data_start", "data_end"],
        master_rows,
    )
    if rates:
        _write_csv(outdir / "cash_rate.csv", ["date", "cd91_rate"], [[d, f"{r:.6f}"] for d, r in sorted(rates.items())])

    # ── 6. 검증 ───────────────────────────────────────────────
    report = validate.run(prices, calendar, support_start="2015-03-02", collection_problems=problems)
    (outdir / "validation_report.md").write_text("\n".join(report.lines), encoding="utf-8")

    version = {
        "financialDataVersion": config.FINANCIAL_DATA_VERSION,
        "universeVersion": config.UNIVERSE_VERSION,
        "collectStart": config.COLLECT_START,
        "supportEnd": config.SUPPORT_END,
        "generatedAt": dt.datetime.now(dt.timezone.utc).isoformat(),
        "seriesCount": len(prices),
        "priceRows": sum(len(s) for s in prices.values()),
        "cashRateRows": len(rates),
        "errors": len(report.errors),
        "warnings": len(report.warnings),
    }
    (outdir / "version.json").write_text(json.dumps(version, ensure_ascii=False, indent=2), encoding="utf-8")

    print("\n=== 백필 완료 ===")
    print(f"시리즈 {len(prices)}개, 가격 {version['priceRows']:,}행, 캘린더 {len(calendar)}일, 금리 {len(rates)}행")
    print(f"검증: 오류 {len(report.errors)}건 / 경고 {len(report.warnings)}건 → {outdir / 'validation_report.md'}")
    for e in report.errors:
        print("  ❌", e)
    for w in report.warnings[:10]:
        print("  ⚠️", w)
    return 1 if report.errors else 0


def _load_existing(outdir: Path) -> tuple[dict[str, dict[str, float]], dict[str, dict], dict[str, float]]:
    """이전 실행 산출물을 베이스라인으로 로드 — --only 부분 실행 시 나머지 시리즈·금리 유지."""
    prices: dict[str, dict[str, float]] = {}
    meta: dict[str, dict] = {}
    rates: dict[str, float] = {}
    dp = outdir / "daily_price.csv"
    if dp.exists():
        with open(dp, encoding="utf-8-sig", newline="") as f:
            reader = csv.reader(f)
            next(reader, None)
            for row in reader:
                if len(row) >= 3:
                    prices.setdefault(row[0], {})[row[1]] = float(row[2])
    am = outdir / "asset_master.csv"
    if am.exists():
        with open(am, encoding="utf-8-sig", newline="") as f:
            reader = csv.reader(f)
            next(reader, None)
            for row in reader:
                if len(row) >= 6:
                    meta[row[0]] = {"type": row[1], "name": row[2], "symbol": row[3],
                                    "listedDate": row[4], "description": row[5]}
    cr = outdir / "cash_rate.csv"
    if cr.exists():
        with open(cr, encoding="utf-8-sig", newline="") as f:
            reader = csv.reader(f)
            next(reader, None)
            for row in reader:
                if len(row) >= 2:
                    rates[row[0]] = float(row[1])
    return prices, meta, rates


def _write_csv(path: Path, header: list[str], rows: list[list]):
    with open(path, "w", newline="", encoding="utf-8-sig") as f:
        writer = csv.writer(f)
        writer.writerow(header)
        writer.writerows(rows)
    print(f"  → {path} ({len(rows):,}행)")


if __name__ == "__main__":
    sys.exit(main())
