"""주식·ETF 일별 수정종가 수집 — FinanceDataReader (분할 반영 수정주가, 배당 미포함 = 계산 정책 §3).

반환 형식: {"YYYY-MM-DD": close(float)}
"""
import time

import FinanceDataReader as fdr

import config


def fetch(symbol: str, start: str, end: str) -> dict[str, float]:
    df = fdr.DataReader(symbol, start, end)
    time.sleep(config.REQUEST_DELAY_SEC)
    if df is None or df.empty:
        return {}
    out: dict[str, float] = {}
    for idx, row in df.iterrows():
        close = row.get("Close")
        if close is None:
            continue
        close = float(close)
        if close != close:  # NaN
            continue
        out[idx.strftime("%Y-%m-%d")] = close
    return out
