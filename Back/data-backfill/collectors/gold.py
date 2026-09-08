"""금 대표 시계열: KRX 금시장 금 99.99K 1kg 종가 (원/g).

1차: data.krx.co.kr 통계 API 직접 호출 (익명 세션 시도).
  data.krx.co.kr의 금시장 메뉴는 웹 UI에서 로그인 벽이 확인됨(2026-09-07).
  익명 API 호출이 막히면 GoldSourceError를 던지고, 수동 CSV 폴백(--gold-csv)을 안내한다.

폴백: KRX 정보데이터시스템(로그인) → 일반상품 → 금시장 → 개별종목 시세 추이 →
  금 99.99K 1kg, 기간 전체 조회 → CSV 다운로드 → `--gold-csv <파일>` 로 투입.
"""
import csv
import time
from pathlib import Path

import requests

import config

BASE = "https://data.krx.co.kr"
MENU_URL = BASE + "/contents/MDC/MDI/mdiLoader/index.cmd?menuId=MDC0201060201"
GEN_URL = BASE + "/comm/bldAttendant/getJsonData.cmd"
ISU_CD_GOLD_1KG = "KRD040200002"  # 금 99.99K 1kg
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Classet-backfill/1.0"


class GoldSourceError(RuntimeError):
    pass


def fetch(start: str, end: str) -> dict[str, float]:
    """start/end: YYYY-MM-DD. 반환: {date: 원/g 종가}"""
    session = requests.Session()
    session.headers.update({"User-Agent": UA, "Referer": MENU_URL})
    session.get(MENU_URL, timeout=30)

    out: dict[str, float] = {}
    start_year = int(start[:4])
    end_year = int(end[:4])
    for year in range(start_year, end_year + 1):
        chunk_start = f"{year}0101" if year > start_year else start.replace("-", "")
        chunk_end = f"{year}1231" if year < end_year else end.replace("-", "")
        resp = session.post(
            GEN_URL,
            data={
                "bld": "dbms/MDC/STAT/standard/MDCSTAT15002",
                "isuCd": ISU_CD_GOLD_1KG,
                "strtDd": chunk_start,
                "endDd": chunk_end,
            },
            timeout=60,
        )
        text = resp.text.strip()
        if (not text) or text.startswith("LOGOUT") or text.startswith("<"):
            raise GoldSourceError(
                "data.krx.co.kr 금시장 API가 익명 세션을 거부했습니다 (응답: %r). "
                "KRX 무료 계정으로 로그인해 금시장 시세 추이를 CSV로 받은 뒤 --gold-csv 로 투입하세요."
                % text[:40]
            )
        data = resp.json()
        rows = None
        for key, value in data.items():
            if isinstance(value, list):
                rows = value
                break
        if rows is None:
            raise GoldSourceError("금시장 응답에서 데이터 블록을 찾지 못했습니다: keys=%s" % list(data.keys()))
        for row in rows:
            date_raw = row.get("TRD_DD") or row.get("trd_dd")
            price_raw = row.get("TDD_CLSPRC") or row.get("CLSPRC") or row.get("tdd_clsprc")
            if not date_raw or not price_raw or price_raw == "-":
                continue
            date = date_raw.replace("/", "-").replace(".", "-")
            out[date] = float(str(price_raw).replace(",", ""))
        time.sleep(config.REQUEST_DELAY_SEC)
    return out


def from_path(path: str) -> dict[str, float]:
    """파일 하나 또는 폴더(안의 *.csv 전부 병합)를 받는다 — KRX 조회 기간 제한으로 연 단위 분할 다운로드 대응."""
    p = Path(path)
    if p.is_dir():
        files = sorted(p.glob("*.csv"))
        if not files:
            raise GoldSourceError("폴더에 CSV가 없습니다: " + path)
        out: dict[str, float] = {}
        for f in files:
            out.update(from_csv(str(f)))
        return out
    return from_csv(path)


def from_csv(path: str) -> dict[str, float]:
    """KRX 정보데이터시스템에서 수동 다운로드한 금시장 CSV를 파싱한다.
    날짜 컬럼('일자' 포함)과 종가 컬럼('종가' 포함)을 이름으로 찾는다. 인코딩 cp949/utf-8 모두 시도."""
    raw = Path(path).read_bytes()
    text = None
    for enc in ("utf-8-sig", "cp949", "utf-8"):
        try:
            text = raw.decode(enc)
            break
        except UnicodeDecodeError:
            continue
    if text is None:
        raise GoldSourceError("금 CSV 인코딩을 해석하지 못했습니다: " + path)

    reader = csv.reader(text.splitlines())
    header = next(reader)
    date_idx = next((i for i, h in enumerate(header) if "일자" in h or "date" in h.lower()), None)
    close_idx = next((i for i, h in enumerate(header) if "종가" in h or "close" in h.lower()), None)
    if date_idx is None or close_idx is None:
        raise GoldSourceError("금 CSV에서 일자/종가 컬럼을 찾지 못했습니다: header=%s" % header)

    out: dict[str, float] = {}
    for row in reader:
        if len(row) <= max(date_idx, close_idx):
            continue
        date = row[date_idx].strip().replace("/", "-").replace(".", "-")
        price = row[close_idx].strip().replace(",", "").replace('"', "")
        if not date or not price or price == "-":
            continue
        out[date] = float(price)
    return out
