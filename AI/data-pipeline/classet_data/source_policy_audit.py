"""Offline source-policy audit for a Back/data-backfill export. No network, DB or settings imports."""
from __future__ import annotations

import argparse
import csv
from datetime import date
from decimal import Decimal, InvalidOperation
import hashlib
import json
from pathlib import Path, PurePosixPath
import re
from urllib.parse import parse_qsl, urlsplit

SCHEMA = "source-policy.v1"
REPORT_SCHEMA = "source-policy-audit.v1"
HEADERS = {
    "asset_master.csv": ["asset_id", "type", "name", "symbol", "listed_date", "description", "data_start", "data_end"],
    "daily_price.csv": ["asset_id", "date", "close_adj"],
    "trading_calendar.csv": ["date"],
    "cash_rate.csv": ["date", "annual_rate"],
}
# Existing project source trust boundary. A matching host is not proof of a document's contents.
OFFICIAL_HOSTS = {"www.bok.or.kr", "ecos.bok.or.kr", "open.krx.co.kr", "data.krx.co.kr", "kind.krx.co.kr", "index.krx.co.kr"}
TOKEN = re.compile(r"[A-Za-z0-9][A-Za-z0-9_.-]{0,99}\Z")
SHA256 = re.compile(r"[a-f0-9]{64}\Z")
POLICY_VALUES = {
    "priceBasis": {"RAW_CLOSE", "SPLIT_ADJUSTED_CLOSE", "PRICE_INDEX", "TOTAL_RETURN_INDEX", "ANNUAL_RATE", "UNKNOWN"},
    "incomeTreatment": {"EXCLUDED", "REINVESTED", "NOT_APPLICABLE", "UNKNOWN"},
    "feeTreatment": {"EXCLUDED", "EMBEDDED", "NOT_APPLICABLE", "UNKNOWN"},
    "taxTreatment": {"EXCLUDED", "EMBEDDED", "NOT_APPLICABLE", "UNKNOWN"},
}
LIMITS = [
    "파일 해시는 제출된 근거와 데이터의 일치만 검사합니다. 공식 문서의 진위와 검수자의 판단을 독립적으로 증명하지 않습니다.",
    "정책 근거가 연결돼도 배당 원장·거래일의 완전성, 실제 DB 적재·배포·실행 결과와의 일치는 별도 검증이 필요합니다.",
    "가격 움직임이나 close_adj 같은 열 이름으로 배당·비용 반영 여부를 추정하지 않습니다. 운영 정책을 자동 변경하지 않습니다.",
]


class AuditError(ValueError):
    def __init__(self, code: str, incomplete: bool = False, file: str | None = None):
        super().__init__(code)
        self.code = code
        self.incomplete = incomplete
        self.file = file


def require(condition, code, incomplete=False, file=None):
    if not condition:
        raise AuditError(code, incomplete, file)


def token(value):
    require(isinstance(value, str) and TOKEN.fullmatch(value), "INVALID_IDENTIFIER")
    return value


def day(value):
    try:
        require(isinstance(value, str) and date.fromisoformat(value).isoformat() == value, "INVALID_DATE")
    except (ValueError, TypeError):
        raise AuditError("INVALID_DATE") from None
    return value


def text_field(value):
    require(isinstance(value, str) and 0 < len(value.strip()) <= 500, "REVIEW_FIELD_MISSING", True)


def local_file(root: Path, relative: str, evidence=False):
    """Only known exports or explicit evidence/ paths; never glob or follow links to other files."""
    require(isinstance(relative, str) and "\\" not in relative and ":" not in relative, "UNSAFE_INPUT_PATH")
    parts = PurePosixPath(relative).parts
    require(parts and not PurePosixPath(relative).is_absolute() and not any(p in {".", ".."} for p in parts), "UNSAFE_INPUT_PATH")
    if evidence:
        require(len(parts) >= 2 and parts[0] == "evidence", "EVIDENCE_PATH_OUTSIDE_DIRECTORY")
        require(Path(relative).suffix.lower() in {".pdf", ".txt", ".md", ".html", ".json", ".csv"}, "EVIDENCE_FILE_TYPE_UNSUPPORTED")
        require(not any(p.startswith(".") or re.search(r"(?i)(secret|credential|api[-_]?key|token|password|service[-_]?key)", p)
                        for p in parts), "SENSITIVE_EVIDENCE_PATH")
    else:
        require(relative in {*HEADERS, "version.json", "source-policy.json"}, "INPUT_FILE_NOT_ALLOWED")
    target = root
    for part in parts:
        target = target / part
        require(not target.is_symlink() and not target.is_junction(), "INPUT_LINK_NOT_ALLOWED")
    require(target.resolve().is_relative_to(root.resolve()), "UNSAFE_INPUT_PATH")
    require(target.is_file(), "EVIDENCE_FILE_MISSING" if evidence else "INPUT_FILE_MISSING", True,
            file=None if evidence else relative)
    return target


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def load_json(path):
    require(path.stat().st_size <= 4 * 1024 * 1024, "JSON_TOO_LARGE")
    def unique(pairs):
        result = {}
        for key, value in pairs:
            require(key not in result, "DUPLICATE_JSON_KEY")
            result[key] = value
        return result
    try:
        data = json.loads(path.read_text(encoding="utf-8-sig"), object_pairs_hook=unique,
                          parse_constant=lambda _: (_ for _ in ()).throw(AuditError("NONFINITE_JSON_NUMBER")))
    except (ValueError, UnicodeError) as exc:
        if isinstance(exc, AuditError):
            raise
        raise AuditError("INVALID_JSON") from None
    require(isinstance(data, dict), "JSON_OBJECT_REQUIRED")
    return data


def csv_rows(path, header):
    with path.open(encoding="utf-8-sig", newline="") as stream:
        reader = csv.DictReader(stream)
        require(reader.fieldnames == header, "CSV_HEADER_MISMATCH", file=path.name)
        for row in reader:
            require(None not in row and all(value is not None for value in row.values()), "CSV_ROW_MALFORMED", file=path.name)
            yield row


def numeric(value, rate=False):
    try:
        number = Decimal(value)
        require(number.is_finite() and (0 <= number < 1 if rate else number > 0), "INVALID_CASH_RATE" if rate else "INVALID_PRICE")
    except InvalidOperation:
        raise AuditError("INVALID_NUMBER") from None


def inspect_bundle(root):
    """Stream the large price CSV; retain only calendar and per-asset range/count state."""
    version_path = local_file(root, "version.json")
    version_hash = digest(version_path)
    version = load_json(version_path)
    identity = token(version.get("financialDataVersion"))
    require(version.get("checksumAlgorithm") == "sha256", "CHECKSUM_ALGORITHM_UNSUPPORTED")
    require(type(version.get("errors")) is int and version["errors"] == 0, "COLLECTOR_ERRORS_OR_UNKNOWN")
    begin, end = day(version.get("collectStart")), day(version.get("supportEnd"))
    require(begin <= end, "INVALID_COLLECTION_RANGE")
    fingerprints = version.get("files")
    require(isinstance(fingerprints, dict), "FILE_CHECKSUMS_MISSING", True)
    paths, hashes = {}, {}
    for name in HEADERS:
        require(isinstance(fingerprints.get(name), str) and SHA256.fullmatch(fingerprints[name]), "FILE_CHECKSUM_MISSING", True, file=name)
        paths[name] = local_file(root, name)
        hashes[name] = digest(paths[name])
        require(hashes[name] == fingerprints[name], "DATA_CHECKSUM_MISMATCH", file=name)
    calendar = []
    for row in csv_rows(paths["trading_calendar.csv"], HEADERS["trading_calendar.csv"]):
        value = day(row["date"])
        require(begin <= value <= end and (not calendar or calendar[-1] < value), "CALENDAR_RANGE_OR_ORDER_INVALID")
        calendar.append(value)
    require(calendar, "CALENDAR_EMPTY", True)
    calendar_set = set(calendar)
    series = {}
    for row in csv_rows(paths["asset_master.csv"], HEADERS["asset_master.csv"]):
        asset = token(row["asset_id"])
        require(asset not in series and asset != "CASH", "DUPLICATE_OR_RESERVED_ASSET")
        require(row["type"] in {"STOCK", "ETF", "BOND_REP", "GOLD_REP"}, "ASSET_TYPE_UNSUPPORTED")
        first, last = day(row["data_start"]), day(row["data_end"])
        require(begin <= first <= last <= end, "ASSET_RANGE_INVALID")
        series[asset] = {"assetId": asset, "assetType": row["type"], "from": first, "through": last, "rowCount": 0}
    require(series, "ASSET_MASTER_EMPTY", True)
    observed = {}
    price_count = 0
    for row in csv_rows(paths["daily_price.csv"], HEADERS["daily_price.csv"]):
        asset, value = row["asset_id"], day(row["date"])
        require(asset in series, "PRICE_ASSET_NOT_IN_MASTER")
        require(value in calendar_set, "PRICE_OUTSIDE_CALENDAR")
        require(asset not in observed or observed[asset] < value, "PRICE_DATE_DUPLICATE_OR_UNSORTED")
        numeric(row["close_adj"])
        item = series[asset]
        require(item["from"] <= value <= item["through"], "PRICE_OUTSIDE_MASTER_RANGE")
        if not item["rowCount"]:
            require(value == item["from"], "MASTER_RANGE_MISMATCH")
        item["rowCount"] += 1
        price_count += 1
        observed[asset] = value
    require(all(observed.get(asset) == item["through"] for asset, item in series.items()), "MASTER_RANGE_MISMATCH")
    positions = {value: index for index, value in enumerate(calendar)}
    for item in series.values():
        item["missingTradingDaysWithinRange"] = positions[item["through"]] - positions[item["from"]] + 1 - item["rowCount"]
    rates = []
    for row in csv_rows(paths["cash_rate.csv"], HEADERS["cash_rate.csv"]):
        value = day(row["date"])
        require(begin <= value <= end and (not rates or rates[-1] < value), "CASH_DATE_RANGE_OR_ORDER_INVALID")
        numeric(row["annual_rate"], rate=True)
        rates.append(value)
    require(rates, "CASH_RATES_EMPTY", True)
    for key, count in (("seriesCount", len(series)), ("priceRows", price_count), ("cashRateRows", len(rates))):
        require(type(version.get(key)) is int and version[key] == count, "VERSION_ROW_COUNT_MISMATCH")
    # Catch files modified during this audit, including after their initial checksum check.
    require(digest(version_path) == version_hash and all(digest(paths[n]) == hashes[n] for n in paths), "INPUT_CHANGED_DURING_AUDIT")
    series["CASH"] = {"assetId": "CASH", "assetType": "CASH", "from": rates[0], "through": rates[-1], "rowCount": len(rates)}
    return {"financialDataVersion": identity, "versionSha256": version_hash, "files": hashes,
            "calendarDays": len(calendar), "series": list(series.values())}


def check_source(root, source, fixture):
    require(isinstance(source, dict), "SOURCE_MISSING", True)
    authority = source.get("authority")
    if authority == "SYNTHETIC" and fixture:
        require(source.get("url") is None, "FIXTURE_URL_MUST_BE_NULL")
    else:
        require(authority == "OFFICIAL", "SOURCE_AUTHORITY_NOT_APPROVED", True)
        try:
            url = urlsplit(source.get("url", ""))
            sensitive_query = any(re.search(r"(?i)(api.?key|token|secret|password|credential|auth)", key)
                                  for key, _ in parse_qsl(url.query))
            allowed = (url.scheme == "https" and url.hostname in OFFICIAL_HOSTS and not url.username
                       and not url.password and not url.port and not sensitive_query)
        except (ValueError, TypeError, AttributeError):
            allowed = False
        require(allowed, "SOURCE_URL_NOT_APPROVED", True)
    text_field(source.get("publisher"))
    target = local_file(root, source.get("path"), evidence=True)
    require(isinstance(source.get("sha256"), str) and SHA256.fullmatch(source["sha256"]), "SOURCE_CHECKSUM_MISSING", True)
    require(digest(target) == source["sha256"], "SOURCE_CHECKSUM_MISMATCH")
    return target, source["sha256"]


def check_declaration(root, actual, entry, sources, fixture, checked_sources):
    require(entry.get("assetType") == actual["assetType"], "POLICY_ASSET_TYPE_MISMATCH")
    require(day(entry.get("from")) <= actual["from"] and day(entry.get("through")) >= actual["through"], "POLICY_RANGE_INCOMPLETE", True)
    text_field(entry.get("sourceField"))
    require(entry.get("transformation") in {"PASSTHROUGH", "SCALE_ONLY", "REBASED", "EX_DATE_REINVESTMENT"}, "TRANSFORMATION_UNCONFIRMED", True)
    policy = entry.get("policy")
    require(isinstance(policy, dict), "POLICY_MISSING", True)
    for key, values in POLICY_VALUES.items():
        require(isinstance(policy.get(key), str) and policy[key] in values, "POLICY_VALUE_UNSUPPORTED")
        require(policy[key] != "UNKNOWN", "POLICY_VALUE_UNKNOWN", True)
    basis, income = policy["priceBasis"], policy["incomeTreatment"]
    allowed = {"STOCK": {"RAW_CLOSE", "SPLIT_ADJUSTED_CLOSE", "TOTAL_RETURN_INDEX"},
               "ETF": {"RAW_CLOSE", "SPLIT_ADJUSTED_CLOSE", "TOTAL_RETURN_INDEX"},
               "BOND_REP": {"PRICE_INDEX", "TOTAL_RETURN_INDEX"}, "GOLD_REP": {"RAW_CLOSE", "PRICE_INDEX"},
               "CASH": {"ANNUAL_RATE"}}
    require(basis in allowed[actual["assetType"]], "POLICY_BASIS_TYPE_CONFLICT")
    if basis == "TOTAL_RETURN_INDEX":
        require(income == "REINVESTED", "POLICY_INCOME_CONFLICT")
    elif actual["assetType"] in {"CASH", "GOLD_REP"}:
        require(income == "NOT_APPLICABLE", "POLICY_INCOME_CONFLICT")
    else:
        require(income == "EXCLUDED", "POLICY_INCOME_CONFLICT")
    if entry["transformation"] == "EX_DATE_REINVESTMENT":
        require(basis == "TOTAL_RETURN_INDEX", "TRANSFORMATION_POLICY_CONFLICT")
    review = entry.get("review")
    require(isinstance(review, dict) and review.get("status") == "REVIEWED", "POLICY_REVIEW_PENDING", True)
    text_field(review.get("reviewedBy"))
    require(day(review.get("reviewedAt")) <= date.today().isoformat(), "REVIEW_DATE_IN_FUTURE")
    # Each semantic field and the extraction mapping must point to an exact reviewed document location.
    references = entry.get("evidence")
    require(isinstance(references, dict), "CLAIM_EVIDENCE_MISSING", True)
    for claim in (*POLICY_VALUES, "sourceField", "transformation"):
        refs = references.get(claim)
        require(isinstance(refs, list) and refs, "CLAIM_EVIDENCE_MISSING", True)
        for ref in refs:
            require(isinstance(ref, dict), "CLAIM_EVIDENCE_INVALID")
            source_id = token(ref.get("sourceId"))
            text_field(ref.get("locator"))
            if source_id not in checked_sources:
                checked_sources[source_id] = check_source(root, sources.get(source_id), fixture)
    return {key: policy[key] for key in POLICY_VALUES}


def audit(bundle):
    root = Path(bundle).resolve()
    report = {"schemaVersion": REPORT_SCHEMA, "status": "INCOMPLETE", "scope": "LOCAL_BUNDLE_ONLY",
              "datasetIntegrity": "UNCONFIRMED", "deploymentStatus": "UNVERIFIED", "portfolioReady": False,
              "series": [], "findings": [], "limits": LIMITS}
    def finding(error, asset=None):
        report["findings"].append({"code": error.code, "severity": "MISSING" if error.incomplete else "ERROR",
                                   **({"file": error.file} if error.file else {}),
                                   **({"assetId": asset} if asset else {})})
    try:
        dataset = inspect_bundle(root)
        report.update(dataset)
        report["datasetIntegrity"] = "MATCHED"
        for item in report["series"]:
            item.update(status="UNKNOWN", policy={key: "UNKNOWN" for key in POLICY_VALUES})
        manifest_path = local_file(root, "source-policy.json")
        manifest_hash = digest(manifest_path)
        manifest = load_json(manifest_path)
        report["policyManifestSha256"] = manifest_hash
        require(manifest.get("schemaVersion") == SCHEMA, "POLICY_SCHEMA_UNSUPPORTED")
        require(manifest.get("purpose") in {"SOURCE_REVIEW", "SYNTHETIC_TEST"}, "POLICY_PURPOSE_MISSING")
        fixture = manifest["purpose"] == "SYNTHETIC_TEST"
        if fixture:
            report["scope"] = "SYNTHETIC_TEST"
        require(manifest.get("financialDataVersion") == dataset["financialDataVersion"], "POLICY_DATA_VERSION_MISMATCH")
        require(manifest.get("versionSha256") == dataset["versionSha256"], "POLICY_VERSION_CHECKSUM_MISMATCH")
        sources = manifest.get("sources")
        require(isinstance(sources, dict), "SOURCES_MISSING", True)
        entries = manifest.get("series")
        require(isinstance(entries, list), "POLICY_SERIES_MISSING", True)
        by_id = {}
        actual_ids = {item["assetId"] for item in report["series"]}
        for entry in entries:
            require(isinstance(entry, dict), "POLICY_ENTRY_INVALID")
            identity = token(entry.get("assetId"))
            require(identity in actual_ids and identity not in by_id, "POLICY_ASSET_UNKNOWN_OR_DUPLICATE")
            by_id[identity] = entry
        checked_sources = {}
        for item in report["series"]:
            try:
                require(item["assetId"] in by_id, "ASSET_POLICY_MISSING", True)
                item["policy"] = check_declaration(root, item, by_id[item["assetId"]], sources, fixture, checked_sources)
                item["status"] = "REVIEWED_DECLARATION_MATCHED"
                item["evidenceSourceIds"] = sorted({ref["sourceId"] for claim in (*POLICY_VALUES, "sourceField", "transformation")
                                                    for ref in by_id[item["assetId"]]["evidence"][claim]})
            except AuditError as exc:
                finding(exc, item["assetId"])
        require(digest(manifest_path) == manifest_hash, "INPUT_CHANGED_DURING_AUDIT")
        require(all(digest(path) == expected for path, expected in checked_sources.values()), "INPUT_CHANGED_DURING_AUDIT")
        require(digest(local_file(root, "version.json")) == dataset["versionSha256"]
                and all(digest(local_file(root, name)) == expected for name, expected in dataset["files"].items()),
                "INPUT_CHANGED_DURING_AUDIT")
        report["sourcesMatched"] = [{"sourceId": identity, "sha256": expected}
                                    for identity, (_, expected) in sorted(checked_sources.items())]
    except AuditError as exc:
        finding(exc)
        if exc.code == "INPUT_CHANGED_DURING_AUDIT":
            report["datasetIntegrity"] = "UNCONFIRMED"
            for item in report["series"]:
                item.update(status="UNKNOWN", policy={key: "UNKNOWN" for key in POLICY_VALUES})
                item.pop("evidenceSourceIds", None)
    except (OSError, ValueError, TypeError, KeyError, AttributeError, csv.Error, RecursionError):
        # Do not echo file contents, arbitrary manifest values or OS paths in diagnostics.
        finding(AuditError("INPUT_UNREADABLE_OR_MALFORMED"))
    errors = any(item["severity"] == "ERROR" for item in report["findings"])
    report["status"] = "INVALID" if errors else "INCOMPLETE" if report["findings"] else (
        "FIXTURE_PASS" if report["scope"] == "SYNTHETIC_TEST" else "REVIEWED_DECLARATIONS_MATCHED")
    report["summary"] = {"seriesCount": len(report["series"]),
                         "matched": sum(s["status"] == "REVIEWED_DECLARATION_MATCHED" for s in report["series"]),
                         "unknown": sum(s["status"] == "UNKNOWN" for s in report["series"])}
    return report


def template(report):
    require(report["datasetIntegrity"] == "MATCHED", "TEMPLATE_REQUIRES_MATCHED_DATASET")
    return {"schemaVersion": SCHEMA, "purpose": "SOURCE_REVIEW", "financialDataVersion": report["financialDataVersion"],
            "versionSha256": report["versionSha256"], "sources": {},
            "series": [{**{key: item[key] for key in ("assetId", "assetType", "from", "through")},
                        "sourceField": "", "transformation": "UNKNOWN", "policy": {key: "UNKNOWN" for key in POLICY_VALUES},
                        "review": {"status": "PENDING", "reviewedBy": "", "reviewedAt": None},
                        "evidence": {key: [] for key in (*POLICY_VALUES, "sourceField", "transformation")}}
                       for item in report["series"]]}


def markdown(report):
    lines = ["# 원천 데이터 정책 점검", "", f"- 결과: **{report['status']}**", f"- 범위: {report['scope']}",
             f"- 파일·버전 무결성: {report['datasetIntegrity']}", "- 운영 적재·실행 검증: UNVERIFIED", "",
             "| 자산 | 종류 | 정책 근거 | 가격 기준 | 배당·분배금 | 내재 수수료 | 내재 세금 |",
             "| --- | --- | --- | --- | --- | --- | --- |"]
    for item in report["series"]:
        lines.append("| " + " | ".join([item["assetId"], item["assetType"], item["status"],
                                            *(item["policy"][key] for key in POLICY_VALUES)]) + " |")
    lines += ["", "## 확인할 항목", ""]
    lines.extend(f"- {item.get('assetId', item.get('file', 'BUNDLE'))}: `{item['code']}` ({item['severity']})" for item in report["findings"])
    if not report["findings"]:
        lines.append("- 제출된 정책 선언과 근거 파일의 연결 검사 통과. 실제 데이터의 의미·운영 적용을 자동 인증한 것은 아닙니다.")
    lines += ["", "## 해석 한계", "", *(f"- {limit}" for limit in LIMITS), ""]
    return "\n".join(lines)


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--bundle", required=True, type=Path, help="백필 version.json과 CSV 4종이 있는 디렉터리")
    parser.add_argument("--output-dir", required=True, type=Path, help="입력 묶음 밖의 보고서 디렉터리")
    parser.add_argument("--write-template", action="store_true", help="검수 대기 상태의 정책 명세 양식도 생성")
    args = parser.parse_args(argv)
    try:
        output = args.output_dir.resolve()
        require(not output.is_relative_to(args.bundle.resolve()), "OUTPUT_MUST_BE_OUTSIDE_BUNDLE")
        names = ["source-policy-audit.json", "source-policy-audit.md", "source-policy.template.json"]
        require(not any((output / name).is_symlink() or (output / name).is_junction() for name in names), "OUTPUT_LINK_NOT_ALLOWED")
        report = audit(args.bundle)
        output.mkdir(parents=True, exist_ok=True)
        (output / names[0]).write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        (output / names[1]).write_text(markdown(report), encoding="utf-8")
        if args.write_template:
            (output / names[2]).write_text(json.dumps(template(report), ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(json.dumps({"status": report["status"], "scope": report["scope"], "summary": report["summary"]}))
        return 1 if report["status"] == "INVALID" else 2 if report["status"] == "INCOMPLETE" else 0
    except (AuditError, OSError) as exc:
        print(json.dumps({"status": "INVALID", "code": exc.code if isinstance(exc, AuditError) else "OUTPUT_UNAVAILABLE"}))
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
