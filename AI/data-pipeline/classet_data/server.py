"""Local read-only integration preview. Public JWT/portfolio APIs remain Spring-owned."""
from __future__ import annotations

from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from itertools import zip_longest
import json
from pathlib import Path
from .resources import static_resource
from urllib.parse import urlsplit

from classet_news.contract import ContractError, IssueDataUnavailable
from classet_news.query import build_issue_response

from .storage import Store


def metadata(run: dict | None) -> dict:
    finance = (run or {}).get("finance", {})
    return {
        "supportedPeriod": {"minDate": "2015-03-01", "maxDate": "2026-07-31", "minimumDays": 365},
        "amountPolicy": {"minimumTotalAmount": 100000, "maximumTotalAmount": 1000000000, "amountUnit": 10000, "minimumAssetAmount": 0},
        "assetCountPolicy": {"maxEtfCount": 5, "maxStockCount": 5, "maxEquityInstrumentCount": 5},
        "mode": "LOCAL_PREVIEW",
        "calculationPolicy": {"id": None, "status": "UNKNOWN", "details": [],
                              "limit": "수집 미리보기는 Spring 실행 결과가 아니며 배당·비용 정책의 적용을 증명하지 않습니다."},
        "executionPolicy": None,
        "returnPolicy": {"portfolioReturnType": "UNVERIFIED", "stock": "UNVERIFIED",
                         "etf": "UNVERIFIED", "bond": "UNVERIFIED", "gold": "UNVERIFIED", "cash": "UNVERIFIED"},
        "plannedPolicy": {"status": "PLANNED_NOT_DEPLOYMENT_PROOF",
                          "calculationPolicyVersion": "buy-and-hold-total-return.v2",
                          "executionPolicy": {"initialPurchase": True, "rebalancing": False, "fractionalUnits": True,
                            "transactionCostRate": 0.0, "taxRate": 0.0, "nonTradingDayPolicy": "NEXT_START_PREVIOUS_END"},
        "returnPolicy": {"portfolioReturnType": "TOTAL_RETURN", "stock": "CASH_DIVIDEND_REINVESTED",
                         "etf": "DISTRIBUTION_REINVESTED", "bond": "INTEREST_REINVESTED_TOTAL_RETURN_INDEX",
                         "gold": "PRICE_RETURN", "cash": "BOK_ECOS_CALL_OVERNIGHT_ACT_365"}},
        "fixedAssets": [{"type": "BOND", "name": "KTB 지수 총수익", "valueType": "TOTAL_RETURN_INDEX"},
                        {"type": "GOLD", "name": "KRX 금현물 99.99_1kg", "valueType": "CLOSE_KRW_PER_GRAM"},
                        {"type": "CASH", "name": "현금성 자산", "valueType": "CASH_TOTAL_RETURN_INDEX"}],
        "dataPolicy": {"universePolicy": "POINT_IN_TIME_SURVIVOR_UNIVERSE", "assetListDependsOnPeriod": True,
                       "notice": "분석 시작일에 존재하고 현재 상장 상태를 유지한 종목만 제공하므로 상장폐지 종목이 제외된 생존편향이 있습니다."},
        "dataStatus": {"status": finance.get("dataStatus", "BUILDING"), "financialDataThrough": None, "issueDataThrough": None},
        "financialDataVersion": None, "universeVersion": "point-in-time-survivors.v1",
        "calculationPolicyVersion": None,
    }


def handler_for(store: Store):
    class Handler(BaseHTTPRequestHandler):
        def log_message(self, fmt, *args):
            pass

        def respond(self, status, payload, content_type="application/json; charset=utf-8"):
            body = payload if isinstance(payload, bytes) else json.dumps(payload, ensure_ascii=False, allow_nan=False).encode()
            self.send_response(status)
            self.send_header("Content-Type", content_type)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Content-Security-Policy", "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'")
            self.end_headers()
            self.wfile.write(body)

        def error(self, status, code, message):
            self.respond(status, {"status": status, "code": code, "message": message})

        def do_GET(self):
            path = urlsplit(self.path).path
            try:
                if path == "/":
                    self.respond(200, static_resource("index.html").read_bytes(), "text/html; charset=utf-8")
                elif path == "/validation/backtests":
                    self.respond(200, static_resource("backtest-validation.html").read_bytes(), "text/html; charset=utf-8")
                elif path == "/internal/validation/backtests":
                    self.respond(200, json.loads((store.root / "backtest-validation/dashboard.json").read_text(encoding="utf-8")))
                elif path == "/health":
                    self.respond(200, {"status": "UP", "mode": "LOCAL_PREVIEW"})
                elif path == "/internal/pipeline/latest":
                    current = store.latest()
                    if current:
                        # Limit the read preview; full normalized records stay in the run artifact.
                        groups = {}
                        for record in current["finance"].get("records", []):
                            groups.setdefault(record.get("type", "UNKNOWN"), []).append(record)
                        preview = []
                        for batch in zip_longest(*groups.values()):
                            preview.extend(record for record in batch if record is not None)
                            if len(preview) >= 100:
                                break
                        current["finance"]["records"] = preview[:100]
                        self.respond(200, current)
                    else:
                        self.error(503, "PIPELINE_NOT_RUN", "아직 데이터 수집을 실행하지 않았습니다.")
                elif path == "/internal/rehearsal/metadata":
                    self.respond(200, metadata(store.latest()))
                else:
                    self.error(404, "NOT_FOUND", "조회 경로를 찾을 수 없습니다.")
            except Exception:
                self.error(503, "DATA_STORE_UNAVAILABLE", "저장된 데이터를 읽을 수 없습니다.")

        def do_POST(self):
            # Read-only computation endpoint for an interval already authorized and loaded by Spring.
            if urlsplit(self.path).path != "/internal/issues/query":
                return self.error(404, "NOT_FOUND", "조회 경로를 찾을 수 없습니다.")
            try:
                length = int(self.headers.get("Content-Length", "0"))
                if not 0 < length <= 64_000:
                    raise ValueError()
                body = json.loads(self.rfile.read(length))
                version = body["issueDataVersion"]
                if not isinstance(version, str) or not isinstance(body["interval"], dict):
                    raise ValueError()
                for field in ("portfolioId", "resultId"):
                    if type(body[field]) is not int or body[field] <= 0:
                        raise ValueError()
                snapshot = store.issues(version)
                self.respond(200, build_issue_response(snapshot, portfolio_id=body["portfolioId"], result_id=body["resultId"],
                                                      expected_issue_data_version=version, interval=body["interval"]))
            except (LookupError, IssueDataUnavailable) as exc:
                if isinstance(exc, KeyError):
                    self.error(400, "INVALID_REQUEST", "필수 요청 항목이 누락됐습니다.")
                else:
                    self.error(503, "ISSUE_DATA_UNAVAILABLE", "요청한 이슈 버전을 읽을 수 없습니다.")
            except (ValueError, TypeError, ContractError):
                self.error(400, "INVALID_REQUEST", "구간 및 버전 요청 형식을 확인하세요.")
            except Exception:
                self.error(503, "ISSUE_DATA_UNAVAILABLE", "요청한 이슈 버전을 읽을 수 없습니다.")
    return Handler


def serve(root: Path, port=8090):
    server = ThreadingHTTPServer(("127.0.0.1", port), handler_for(Store(root)))
    print(f"Classet 데이터 미리보기: http://127.0.0.1:{port}", flush=True)
    server.serve_forever()
