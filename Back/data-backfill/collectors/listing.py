"""지원 종목 유니버스 조회 — 하드코딩 목록 대신 공개 소스에서 동적으로 구성한다.

- 단일종목: KIND 상장법인목록(kind.krx.co.kr, 공개 다운로드) — 코스피 전 종목 + 상장일 + 업종
- ETF: FinanceDataReader ETF/KR — Category로 자산군 순도 필터

자산군 순도 규칙(계산 정책 §7): 주식 자산군에는 주식형만 넣는다.
채권형·금/원자재형·혼합형 ETF는 채권·금 자산군과 중복되므로 제외하고,
레버리지·인버스는 매수후보유 장기 보유와 상품 구조가 맞지 않아 제외한다.

pykrx는 2026년 기준 KRX 로그인(KRX_ID/KRX_PW)을 요구해 사용하지 않는다.
"""
import io
import re

import pandas as pd
import requests

KIND_URL = ("https://kind.krx.co.kr/corpgeneral/corpList.do"
            "?method=download&searchType=13&marketType=stockMkt")
UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Classet-backfill/1.0"}

# FDR ETF Category → 서비스 표시용 분류. 여기 없는 카테고리는 주식 자산군에서 제외한다.
ETF_EQUITY_CATEGORIES = {1: "시장대표", 2: "섹터·테마", 4: "해외주식"}

# 주식형이어도 파생 구조가 섞인 상품은 제외 (커버드콜·합성·선물형 등)
ETF_NAME_EXCLUDE = re.compile(
    r"레버리지|인버스|2X|3X|커버드콜|합성|선물|채권|금리|국고채|머니마켓|혼합|TR채권", re.IGNORECASE)

STOCK_NAME_EXCLUDE = re.compile(r"스팩|기업인수목적")


def _clean(text: str) -> str:
    """CSV 계약을 단순하게 유지하기 위해 구분자·따옴표·줄바꿈을 제거한다."""
    return re.sub(r"[\s]+", " ", text.replace(",", " ·").replace('"', "")).strip()


def kospi_stocks() -> list[dict]:
    """코스피 상장 종목: {code, name, listedDate, description}"""
    resp = requests.get(KIND_URL, headers=UA, timeout=90)
    resp.raise_for_status()
    df = pd.read_html(io.StringIO(resp.content.decode("cp949")))[0]

    out: list[dict] = []
    for _, row in df.iterrows():
        code = str(row["종목코드"]).strip()
        if code.isdigit():
            code = code.zfill(6)
        if not re.fullmatch(r"\d{6}", code):
            continue  # 특수 코드(전환우선주 등) 제외
        name = _clean(str(row["회사명"]))
        if STOCK_NAME_EXCLUDE.search(name):
            continue
        sector = str(row.get("업종", "")).strip()
        product = str(row.get("주요제품", "")).strip()
        desc = sector if not product or product == "nan" else f"{sector} · {product}"
        desc = _clean(desc)
        listed = str(row.get("상장일", "")).strip()
        out.append({
            "code": code,
            "name": name,
            "listedDate": listed if re.fullmatch(r"\d{4}-\d{2}-\d{2}", listed) else "",
            "description": desc[:200],
        })
    out.sort(key=lambda a: a["name"])
    return out


def equity_etfs() -> list[dict]:
    """주식형 ETF만: {code, name, listedDate(빈값), description}"""
    import FinanceDataReader as fdr

    df = fdr.StockListing("ETF/KR")
    out: list[dict] = []
    for _, row in df.iterrows():
        category = int(row["Category"]) if str(row["Category"]).isdigit() else -1
        if category not in ETF_EQUITY_CATEGORIES:
            continue
        name = _clean(str(row["Name"]))
        if ETF_NAME_EXCLUDE.search(name):
            continue
        code = str(row["Symbol"]).strip().zfill(6)
        if not re.fullmatch(r"\d{6}", code):
            continue
        out.append({
            "code": code,
            "name": name,
            "listedDate": "",  # ETF 상장일은 목록에 없음 — data_start로 갈음
            "description": f"ETF · {ETF_EQUITY_CATEGORIES[category]}",
        })
    out.sort(key=lambda a: a["name"])
    return out
