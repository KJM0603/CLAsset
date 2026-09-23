"""종목 규모(주식 시가총액 · ETF 순자산총액) 스냅샷 — 선택 화면의 기본 정렬 키.

목록 화면은 300개(ETF)·782개(단일종목)를 한 번에 펼치는데, 이름순·코드순으로는
사용자가 실제로 담고 싶어 하는 주요 종목이 어디 있는지 알 수 없다. 규모로 정렬하면
상위 몇 개만 봐도 의도한 종목에 닿는다.

**이 값은 표시 순서 전용이다.** 백테스트 계산에는 전혀 쓰지 않는다. 가격 데이터 계약
(asset_master · daily_price)과 분리된 참조 데이터라, 가격 데이터셋을 다시 반입해도
이 값은 영향을 받지 않고 그 반대도 같다.

## 기준 시점이 과거가 아니라 스냅샷인 이유

ETF 순자산총액은 과거 시점 값을 공개 소스에서 구할 수 없다. 주식 시총만 과거로 맞추면
두 목록의 기준이 어긋나므로, 둘 다 수집 시점 스냅샷 하나로 고정하고 화면에 기준일을
밝힌다. 2015년 시작 구간에 2026년 규모 순서를 보여주는 약한 룩어헤드가 남지만,
계산이 아니라 목록 정렬에만 닿는다 (계산 정책 §7 의 선택 차단 판정과는 무관).
"""
import re

# FDR ETF 목록의 MarCap 은 억원 단위, KRX 주식 목록의 Marcap 은 원 단위다.
# 저장은 원 단위로 통일한다.
ETF_MARCAP_UNIT_WON = 100_000_000


def _clean(text: str) -> str:
    return re.sub(r"[\s]+", " ", str(text).replace(",", " ·").replace('"', "")).strip()


def stock_marcaps() -> dict[str, int]:
    """코스피 종목 코드 → 시가총액(원). 값이 없거나 0 이하인 종목은 담지 않는다."""
    import FinanceDataReader as fdr

    df = fdr.StockListing("KOSPI")
    out: dict[str, int] = {}
    for _, row in df.iterrows():
        code = str(row["Code"]).strip().zfill(6)
        if not re.fullmatch(r"\d{6}", code):
            continue
        marcap = row.get("Marcap")
        if marcap is None or not str(marcap).strip() or float(marcap) <= 0:
            continue
        out[code] = int(float(marcap))
    return out


def etf_marcaps() -> dict[str, int]:
    """ETF 코드 → 순자산총액(원). 억원 단위 원본을 원으로 환산한다."""
    import FinanceDataReader as fdr

    df = fdr.StockListing("ETF/KR")
    out: dict[str, int] = {}
    for _, row in df.iterrows():
        code = str(row["Symbol"]).strip().zfill(6)
        if not re.fullmatch(r"\d{6}", code):
            continue
        marcap = row.get("MarCap")
        if marcap is None or not str(marcap).strip() or float(marcap) <= 0:
            continue
        out[code] = int(float(marcap) * ETF_MARCAP_UNIT_WON)
    return out
