"""Explicit price-only research calculation; never a certified total-return API result."""
from __future__ import annotations

import argparse
from collections import defaultdict
from datetime import date, timedelta
from decimal import Decimal, localcontext, ROUND_HALF_UP
import json
from pathlib import Path

from .backtest_collect import ROOT, SELECTED
from .finance import normalize_krx
from .storage import digest, write_json

D = Decimal
PORTFOLIO = [("ETF", "069500", "KODEX 200", 4000000), ("STOCK", "005930", "삼성전자", 4000000),
             ("STOCK", "005380", "현대차", 2000000), ("BOND", "KTB", "KTB 채권 총수익지수", 2000000),
             ("CASH", "CASH", "현금", 2000000), ("GOLD", "04020000", "KRX 금현물", 6000000)]


def rounded(value, places=4):
    quantized = value.quantize(D(10) ** -places, rounding=ROUND_HALF_UP)
    return int(quantized) if places == 0 else float(quantized)


def load_verified_raw(period):
    directory = ROOT / period
    report = json.loads((directory / "finance.json").read_text(encoding="utf-8"))
    if report["completedJobs"] != report["totalJobs"]:
        raise ValueError("FINANCIAL_COLLECTION_NOT_COMPLETE")
    if len(report["rawFiles"]) != report["totalJobs"] or len({(raw["date"], raw["dataset"]) for raw in report["rawFiles"]}) != report["totalJobs"]:
        raise ValueError("FINANCIAL_SOURCE_REQUEST_FAILED")
    trading_dates = report["tradingDates"]
    records, errors = [], []
    # Re-normalize preserved raw responses, with the observed historical product-name aliases.
    for raw in report["rawFiles"]:
        if raw["date"] not in trading_dates:
            continue
        payload = Path(raw["path"]).read_bytes()
        if digest(payload) != raw["sha256"]:
            raise ValueError("RAW_CHECKSUM_MISMATCH")
        rows = json.loads(payload.decode("utf-8-sig"))["OutBlock_1"]
        dataset = raw["dataset"]
        if dataset in SELECTED:
            rows = [row for row in rows if row.get("ISU_CD") in SELECTED[dataset]]
        values, issues = normalize_krx(dataset, rows, raw["date"])
        records.extend(values)
        errors.extend(issues)
    if errors:
        write_json(directory / "normalization-errors.json", errors)
        raise ValueError("FINANCIAL_NORMALIZATION_FAILED")
    expected_jobs = len(trading_dates) * 4
    actual_jobs = sum(raw["date"] in trading_dates for raw in report["rawFiles"])
    if actual_jobs != expected_jobs:
        raise ValueError("FINANCIAL_RAW_COVERAGE_INCOMPLETE")
    cash = json.loads((directory / "cash.json").read_text(encoding="utf-8"))
    for raw in cash["rawFiles"]:
        if digest(Path(raw["path"]).read_bytes()) != raw["sha256"]:
            raise ValueError("CASH_RAW_CHECKSUM_MISMATCH")
    if any(issue["code"] not in {"PUBLICATION_AVAILABILITY_UNVERIFIED"} for issue in cash["issues"]):
        raise ValueError("CASH_DATA_INCOMPLETE")
    write_json(directory / "normalized-selected.json", {"tradingDates": trading_dates, "records": records, "cashRates": cash["records"]})
    write_json(directory / "normalization-validation.json", {
        "status": "VALIDATED_FOR_REFERENCE_ONLY", "productionReady": False,
        "rawFilesVerified": len(report["rawFiles"]) + len(cash["rawFiles"]),
        "tradingDayCount": len(trading_dates), "normalizedPriceCount": len(records),
        "cashObservationCount": len(cash["records"]),
        "notes": ["Reprocessed all preserved raw responses using historical gold-name aliases and stable source code.",
                  "Non-trading dates excluded using the KRX stock-feed trading calendar; original first-pass reports preserved."]})
    return trading_dates, records, cash["records"], report["requestedPeriod"]


def calculate(trading_dates, records, rates):
    if len(trading_dates) < 2:
        raise ValueError("At least two valuation dates required")
    by_code = defaultdict(dict)
    for row in records:
        key = "KTB" if row["assetType"] == "BOND" else row["sourceCode"]
        if row["tradeDate"] in by_code[key]:
            raise ValueError("DUPLICATE_ASSET_DATE")
        value = D(row["value"])
        if not value.is_finite() or value <= 0:
            raise ValueError("INVALID_ASSET_VALUE")
        by_code[key][row["tradeDate"]] = value
    rate_map = {date.fromisoformat(row["tradeDate"]): D(row["value"]) for row in rates}
    if len(rate_map) != len(rates):
        raise ValueError("DUPLICATE_RATE_DATE")
    days = sorted(rate_map)
    cash_index = D(1)
    cash_values = {trading_dates[0]: cash_index}
    day = date.fromisoformat(trading_dates[0]) + timedelta(days=1)
    final = date.fromisoformat(trading_dates[-1])
    while day <= final:
        available = [observed for observed in days if observed < day]
        if not available or (day - available[-1]).days > 14:
            raise ValueError("CASH_RATE_COVERAGE_GAP")
        rate = rate_map[available[-1]]
        if not rate.is_finite() or rate <= -36500:
            raise ValueError("INVALID_CASH_RATE")
        cash_index *= D(1) + rate / D(100) / D(365)
        cash_values[day.isoformat()] = cash_index
        day += timedelta(days=1)
    by_code["CASH"] = cash_values
    daily = []
    for day in trading_dates:
        values = {}
        for asset_type, code, name, amount in PORTFOLIO:
            if day not in by_code[code]:
                # Only fixed bond/gold observations may use past valid values; equities never silently fill.
                prior = [known for known in by_code[code] if known < day]
                if asset_type not in {"BOND", "GOLD"} or not prior:
                    raise ValueError(f"PRICE_MISSING:{code}:{day}")
                by_code[code][day] = by_code[code][max(prior)]
            if trading_dates[0] not in by_code[code]:
                raise ValueError("START_PRICE_MISSING")
            values[code] = D(amount) * by_code[code][day] / by_code[code][trading_dates[0]]
        daily.append({"date": day, "values": values, "value": sum(values.values(), D(0))})
    total = D(sum(item[3] for item in PORTFOLIO))
    peak, peak_index, drawdown, trough_index, start_index = daily[0]["value"], 0, D(0), 0, 0
    for index, point in enumerate(daily):
        if point["value"] > peak:
            peak, peak_index = point["value"], index
        loss = point["value"] / peak - D(1)
        if loss < drawdown:
            drawdown, trough_index, start_index = loss, index, peak_index
    windows = [(start_index, trough_index, "MDD")]
    if len(daily) > 20:
        returns = [(daily[i]["value"] / daily[i-20]["value"] - D(1), i-20, i) for i in range(20, len(daily))]
        minimum = min(returns, key=lambda row: (row[0], row[1]))
        maximum = min(returns, key=lambda row: (-row[0], row[1]))
        windows.extend([(minimum[1], minimum[2], "DOWN20"), (maximum[1], maximum[2], "UP20")])
    merged = {}
    for left, right, kind in windows:
        merged.setdefault((left, right), []).append(kind)
    intervals = []
    for number, ((left, right), kinds) in enumerate(sorted(merged.items()), 1):
        starting = daily[left]
        ending = daily[right]
        interval_return = ending["value"] / starting["value"] - D(1)
        groups = {"EQUITY": ["069500", "005930", "005380"], "BOND": ["KTB"], "GOLD": ["04020000"], "CASH": ["CASH"]}
        assets = []
        for group, codes in groups.items():
            before = sum(starting["values"][code] for code in codes)
            after = sum(ending["values"][code] for code in codes)
            weight, growth = before / starting["value"], after / before - D(1)
            assets.append({"assetClass": group, "ratio": rounded(weight), "returnRate": rounded(growth), "contribution": rounded(weight * growth)})
        # Make the displayed rounded weights sum exactly to one without modifying internal valuation.
        assets[-1]["ratio"] = rounded(D(1) - sum(D(str(item["ratio"])) for item in assets[:-1]))
        intervals.append({"intervalId": number, "types": kinds, "startDate": starting["date"], "endDate": ending["date"],
                          "returnRate": rounded(interval_return), "assets": assets})
    return {"initialValue": int(total), "finalValue": rounded(daily[-1]["value"], 0),
            "returnRate": rounded(daily[-1]["value"] / total - D(1)), "maxDrawdown": rounded(drawdown),
            "actualStartDate": trading_dates[0], "actualEndDate": trading_dates[-1], "tradingDayCount": len(trading_dates),
            "assets": [{"type": kind, "code": code, "name": name, "initialValue": amount,
                        "initialRatio": rounded(D(amount) / total), "finalValue": rounded(daily[-1]["values"][code], 0),
                        "returnRate": rounded(daily[-1]["values"][code] / D(amount) - D(1)),
                        "startObservation": str(by_code[code][trading_dates[0]]), "endObservation": str(by_code[code][trading_dates[-1]])}
                       for kind, code, name, amount in PORTFOLIO],
            "daily": [{"date": row["date"], "value": rounded(row["value"], 0),
                       "assetValues": {code: rounded(value, 0) for code, value in row["values"].items()}} for row in daily], "intervals": intervals}


def run(period):
    dates, records, rates, requested = load_verified_raw(period)
    with localcontext() as context:
        context.prec = 36
        result = calculate(dates, records, rates)
    result.update({"mode": "PRICE_ONLY_NEWS_REFERENCE", "productionReady": False, "requestedPeriod": requested,
                   "minimumPeriodException": period == "september-2025", "financialDataVersion": None,
                   "policy": {"equity": "RAW_CLOSE_NO_DIVIDEND_REINVESTMENT", "bond": "KTB_TOTAL_RETURN_INDEX",
                              "gold": "KRX_KRW_PER_GRAM", "cash": "ECOS_PREVIOUS_OBSERVATION_ACT365_ASSUMPTION",
                              "rebalancing": False, "fees": 0, "taxes": 0, "fractionalUnits": True,
                              "windowDefinition": "20_TRADING_DAY_RETURNS_21_VALUATION_POINTS", "ties": "EARLIEST_START"},
                   "limitations": ["주식·ETF 배당/분배금 미포함 및 기업행위 완전성 미인증으로 정식 총수익 결과가 아닙니다.",
                                   "현금은 전일 이전 최신 관측금리가 사용 가능했다고 가정했으며 과거 공표시각을 검증하지 못했습니다.",
                                   "DOWN20은 20거래일 수익률의 최솟값으로, 해당 월에 20일 하락 창이 없으면 양수일 수 있습니다."]})
    write_json(ROOT / period / "reference-result.json", result)
    print(json.dumps({key: result[key] for key in ("mode", "finalValue", "returnRate", "maxDrawdown", "intervals")}, ensure_ascii=False))
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--period", choices=("september-2025", "five-years"), required=True)
    run(parser.parse_args().period)
