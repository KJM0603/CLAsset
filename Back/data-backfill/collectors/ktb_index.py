"""채권 대표 시계열: KRX KTB 지수 · 총수익지수 (index.krx.co.kr, 무로그인).

엔드포인트 (2026-09-07 브라우저 실측으로 확보):
  1) GET  /contents/COM/GenerateOTP.jspx?bld=MKD/10/1001/10010303/mkd10010303&name=form  → OTP
  2) POST /contents/IDX/99/IDX99000001.jspx
       period_strt_dd=YYYYMMDD, period_end_dd=YYYYMMDD, pagePath=..., code=<OTP>
  응답 block1[].trd_dd("YYYY/MM/DD"), tot_earng_idx("12,865.04") — 총수익지수.
  2015-01-02부터 데이터 존재 확인됨 (2006년은 없음).

연 단위로 나눠 수집한다 (한 번에 긴 기간을 요청하면 서버가 자를 수 있음).
"""
import time

import requests

import config

BASE = "https://index.krx.co.kr"
BLD = "MKD/10/1001/10010303/mkd10010303"
PAGE_PATH = "/contents/MKD/10/1001/10010303/MKD10010303.jsp"
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Classet-backfill/1.0"


def fetch(start: str, end: str) -> dict[str, float]:
    """start/end: YYYY-MM-DD. 반환: {date: 총수익지수}"""
    session = requests.Session()
    session.headers.update({"User-Agent": UA, "Referer": BASE + PAGE_PATH})
    session.get(BASE + PAGE_PATH, timeout=30)  # 세션 쿠키 워밍

    out: dict[str, float] = {}
    start_year = int(start[:4])
    end_year = int(end[:4])
    for year in range(start_year, end_year + 1):
        chunk_start = f"{year}0101" if year > start_year else start.replace("-", "")
        chunk_end = f"{year}1231" if year < end_year else end.replace("-", "")
        rows = _fetch_chunk(session, chunk_start, chunk_end)
        for row in rows:
            date = row["trd_dd"].replace("/", "-")
            out[date] = float(row["tot_earng_idx"].replace(",", ""))
        time.sleep(config.REQUEST_DELAY_SEC)
    return out


def _fetch_chunk(session: requests.Session, start_yyyymmdd: str, end_yyyymmdd: str) -> list[dict]:
    otp = session.get(
        BASE + "/contents/COM/GenerateOTP.jspx",
        params={"bld": BLD, "name": "form", "_": str(int(time.time() * 1000))},
        timeout=30,
    ).text.strip()
    resp = session.post(
        BASE + "/contents/IDX/99/IDX99000001.jspx",
        data={
            "period_strt_dd": start_yyyymmdd,
            "period_end_dd": end_yyyymmdd,
            "pagePath": PAGE_PATH,
            "code": otp,
        },
        timeout=60,
    )
    resp.raise_for_status()
    text = resp.text.strip()
    if not text:
        return []
    data = resp.json()
    return data.get("block1", [])
