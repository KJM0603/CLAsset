"""Bounded official-source collection. Observations are not approved backtest data."""
from __future__ import annotations

import hashlib
import json
import os
import time
from datetime import date, timedelta
from decimal import Decimal, InvalidOperation
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import quote
from urllib.request import Request, urlopen

DATASETS = {
    "kospi_stock": ("sto/stk_bydd_trd", "STOCK"),
    "kosdaq_stock": ("sto/ksq_bydd_trd", "STOCK"),
    "etf": ("etp/etf_bydd_trd", "ETF"),
    "bond_index": ("idx/bon_dd_trd", "BOND"),
    "gold": ("gen/gold_bydd_trd", "GOLD"),
}


def _number(value, positive=True):
    try:
        number = Decimal(str(value).replace(",", ""))
    except InvalidOperation:
        raise ValueError("INVALID_NUMBER") from None
    if not number.is_finite() or (positive and number <= 0):
        raise ValueError("INVALID_NUMBER")
    return number


def _download(url, headers, settings):
    for attempt in range(int(settings.get("retries", 2)) + 1):
        try:
            request = Request(url, headers={"User-Agent": "Classet-data-pipeline/1.0", **headers})
            with urlopen(request, timeout=float(settings.get("timeout_seconds", 30))) as response:
                return response.read()
        except (HTTPError, URLError, TimeoutError, OSError) as exc:
            retryable = not isinstance(exc, HTTPError) or exc.code == 429 or exc.code >= 500
            if not retryable or attempt >= int(settings.get("retries", 2)):
                # URLs can contain ECOS credentials: never propagate exception text.
                code = f"HTTP_{exc.code}" if isinstance(exc, HTTPError) else "NETWORK_ERROR"
                raise RuntimeError(code) from None
            time.sleep(min(2 ** attempt, 8))


def _raw(output, relative, url, headers, settings, validate):
    path = output / "raw" / relative
    checksum = path.with_suffix(".sha256")
    cached = False
    if not settings.get("refresh", False) and path.exists() and checksum.exists():
        payload = path.read_bytes()
        cached = hashlib.sha256(payload).hexdigest() == checksum.read_text().strip()
    if not cached:
        payload = _download(url, headers, settings)
    try:
        parsed = json.loads(payload.decode("utf-8-sig"))
    except (ValueError, UnicodeError):
        raise ValueError("INVALID_JSON") from None
    validate(parsed)
    digest = hashlib.sha256(payload).hexdigest()
    if not cached:
        path.parent.mkdir(parents=True, exist_ok=True)
        temporary = path.with_suffix(".tmp")
        temporary.write_bytes(payload)
        temporary.replace(path)
        checksum.write_text(digest, encoding="ascii")
        time.sleep(float(settings.get("request_interval_seconds", .12)))
    return parsed, {"path": str(path), "sha256": digest, "cached": cached}


def _krx_shape(data):
    if not isinstance(data, dict) or not isinstance(data.get("OutBlock_1"), list):
        raise ValueError("INVALID_KRX_RESPONSE")


def _ecos_shape(data):
    if not isinstance(data, dict) or not isinstance(data.get("StatisticSearch"), dict):
        raise ValueError("INVALID_ECOS_RESPONSE")
    search = data["StatisticSearch"]
    if not isinstance(search.get("row"), list) or not isinstance(search.get("list_total_count"), int) or search["list_total_count"] < 0:
        raise ValueError("INVALID_ECOS_RESPONSE")


def normalize_krx(dataset, rows, day):
    """Return valid observations plus row diagnostics; never upgrade raw CLOSE."""
    asset_type = DATASETS[dataset][1]
    selected = rows
    if asset_type == "BOND":
        selected = [r for r in rows if isinstance(r, dict) and r.get("BND_IDX_GRP_NM") == "KTB 지수"]
    elif asset_type == "GOLD":
        selected = [r for r in rows if isinstance(r, dict) and r.get("ISU_CD") == "04020000"
                    and str(r.get("ISU_NM", "")).casefold() in {"금 99.99_1kg", "금 99.99k"}]
    if rows and asset_type in ("BOND", "GOLD") and len(selected) != 1:
        return [], [{"code": "PROXY_NOT_UNIQUE", "dataset": dataset, "date": day}]
    records, issues, seen = [], [], set()
    for index, row in enumerate(selected):
        try:
            if not isinstance(row, dict) or row.get("BAS_DD", "").replace("-", "") != day.replace("-", ""):
                raise ValueError("DATE_MISMATCH")
            value = _number(row.get("TOT_EARNG_IDX") if asset_type == "BOND" else row.get("TDD_CLSPRC"))
            source_code = "KTB" if asset_type == "BOND" else str(row.get("ISU_CD", ""))
            if not source_code:
                raise ValueError("MISSING_SOURCE_CODE")
            if source_code in seen:
                raise ValueError("DUPLICATE_ASSET_DATE")
            seen.add(source_code)
            if asset_type != "BOND":
                # Missing OHLC is retained as an explicit quality issue, never inferred.
                prices = [_number(row.get(field)) for field in ("TDD_LWPRC", "TDD_OPNPRC", "TDD_HGPRC")]
                low, opening, high = prices
                if not low <= opening <= high or not low <= value <= high:
                    raise ValueError("INVALID_OHLC")
            records.append({"tradeDate": day, "assetType": asset_type, "sourceCode": source_code,
                            "name": row.get("ISU_NM", "KTB 지수 총수익"), "value": str(value),
                            "valueType": "TOTAL_RETURN_INDEX" if asset_type == "BOND" else "CLOSE_KRW_PER_GRAM" if asset_type == "GOLD" else "CLOSE",
                            "currency": "KRW", "source": "KRX", "dataset": dataset})
        except (ValueError, TypeError, AttributeError) as exc:
            code = str(exc) if isinstance(exc, ValueError) else "INVALID_ROW"
            issues.append({"code": code, "dataset": dataset, "date": day, "rowIndex": index})
    return records, issues


def collect(start_date: str, end_date: str, output: Path, settings: dict) -> dict:
    start, end = date.fromisoformat(str(start_date)), date.fromisoformat(str(end_date))
    if end < start or (end - start).days + 1 > int(settings.get("max_days", 31)):
        raise ValueError("Collection requires an ordered range within max_days (default 31).")
    output = Path(output)
    result = {"status": "unavailable", "requestedPeriod": {"startDate": start.isoformat(), "endDate": end.isoformat()},
              "records": [], "rawFiles": [], "issues": [], "productionReady": False}
    def issue(code, dataset, **kwargs):
        result["issues"].append({"code": code, "dataset": dataset, **kwargs})
    key = settings.get("KRX_AUTH_KEY") or os.environ.get("KRX_AUTH_KEY")
    if not key:
        issue("MISSING_CREDENTIAL", "KRX", environmentVariable="KRX_AUTH_KEY")
    else:
        for offset in range((end - start).days + 1):
            day = start + timedelta(days=offset)
            for dataset, (endpoint, _) in DATASETS.items():
                try:
                    raw, info = _raw(output, Path("krx") / dataset / f"{day:%Y%m%d}.json",
                                     f"https://data-dbg.krx.co.kr/svc/apis/{endpoint}?basDd={day:%Y%m%d}",
                                     {"AUTH_KEY": key}, settings, _krx_shape)
                    result["rawFiles"].append({**info, "dataset": dataset, "date": day.isoformat()})
                    rows = raw["OutBlock_1"]
                    if not rows:
                        issue("EMPTY_RESPONSE_CALENDAR_UNVERIFIED", dataset, date=day.isoformat())
                    records, problems = normalize_krx(dataset, rows, day.isoformat())
                    result["records"].extend(records)
                    result["issues"].extend(problems)
                except (ValueError, RuntimeError) as exc:
                    issue(str(exc), dataset, date=day.isoformat())
    key = settings.get("ECOS_API_KEY") or os.environ.get("ECOS_API_KEY")
    if not key:
        issue("MISSING_CREDENTIAL", "ECOS", environmentVariable="ECOS_API_KEY")
    else:
        history_start = start - timedelta(days=14)
        page_size, first, seen = 1000, 1, set()
        try:
            while True:
                url = (f"https://ecos.bok.or.kr/api/StatisticSearch/{quote(str(key), safe='')}/json/kr/"
                       f"{first}/{first + page_size - 1}/817Y002/D/{history_start:%Y%m%d}/{end:%Y%m%d}/010101000")
                raw, info = _raw(output, Path("ecos") / f"817Y002-010101000-{history_start:%Y%m%d}-{end:%Y%m%d}-{first}.json",
                                 url, {}, settings, _ecos_shape)
                result["rawFiles"].append({**info, "dataset": "ecos_call_rate"})
                search = raw["StatisticSearch"]
                for row in search["row"]:
                    try:
                        day = date.fromisoformat(row["TIME"])
                        if not history_start <= day <= end or row.get("ITEM_CODE1") != "010101000" or row.get("STAT_CODE") != "817Y002":
                            raise ValueError("INVALID_ECOS_SERIES")
                        if row.get("UNIT_NAME") not in (None, "연%", "%", "연 %"):
                            raise ValueError("INVALID_ECOS_UNIT")
                        if day in seen:
                            raise ValueError("DUPLICATE_RATE_DATE")
                        value = _number(row["DATA_VALUE"], positive=False)
                        seen.add(day)
                        result["records"].append({"tradeDate": day.isoformat(), "assetType": "CASH", "sourceCode": "817Y002:010101000",
                            "name": "콜금리(1일, 전체거래)", "value": str(value), "valueType": "ANNUAL_RATE_PERCENT",
                            "currency": "KRW", "source": "ECOS", "dataset": "ecos_call_rate", "publishedAt": None})
                    except (KeyError, ValueError, TypeError):
                        issue("INVALID_ECOS_ROW", "ecos_call_rate")
                total = search["list_total_count"]
                if first + len(search["row"]) - 1 >= total:
                    break
                if not search["row"] or first > 100000:
                    raise ValueError("INCOMPLETE_ECOS_PAGINATION")
                first += len(search["row"])
        except (ValueError, RuntimeError) as exc:
            issue(str(exc), "ecos_call_rate")
    issue("TOTAL_RETURN_DATA_INCOMPLETE", "STOCK_ETF", message="Corporate actions and verified distributions are not yet supplied; raw closing prices are not eligible for total-return backtests.")
    issue("PUBLICATION_AVAILABILITY_UNVERIFIED", "ecos_call_rate", message="Observation dates do not prove prior-day publication; rates are observations, not a cash total-return index.")
    issue("UNIVERSE_AND_CALENDAR_UNVERIFIED", "KRX", message="Collected rows are observations; listing history, eligibility, and holiday explanations require validation.")
    result["status"] = "collected_with_readiness_issues" if result["records"] else "unavailable"
    result["counts"] = {"records": len(result["records"]), "rawFiles": len(result["rawFiles"]), "issues": len(result["issues"])}
    return result
