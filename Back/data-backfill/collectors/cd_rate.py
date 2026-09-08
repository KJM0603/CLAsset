"""현금 금리: 한국은행 ECOS CD(91일) 일별 금리 (통계코드 817Y002).

CD(91일)의 세부 항목코드는 하드코딩하지 않고 StatisticItemList에서 이름으로 찾는다.
API 키: 환경변수 ECOS_API_KEY 또는 --ecos-key. https://ecos.bok.or.kr 에서 무료 발급.
반환: {date: 연율 소수} (예: 3.65% → 0.0365)
"""
import requests

STAT_CODE = "817Y002"  # 시장금리(일별)
BASE = "https://ecos.bok.or.kr/api"


class EcosError(RuntimeError):
    pass


def find_cd_item_code(api_key: str) -> tuple[str, str]:
    url = f"{BASE}/StatisticItemList/{api_key}/json/kr/1/300/{STAT_CODE}"
    data = requests.get(url, timeout=30).json()
    if "StatisticItemList" not in data:
        raise EcosError("ECOS 항목 목록 조회 실패: %s" % str(data)[:200])
    rows = data["StatisticItemList"]["row"]
    for row in rows:
        name = row.get("ITEM_NAME", "")
        if "CD" in name and "91" in name:
            return row["ITEM_CODE"], name
    raise EcosError("817Y002에서 CD(91일) 항목을 찾지 못했습니다: %s" % [r.get("ITEM_NAME") for r in rows][:20])


def fetch(api_key: str, start: str, end: str) -> tuple[dict[str, float], str]:
    item_code, item_name = find_cd_item_code(api_key)
    start_c = start.replace("-", "")
    end_c = end.replace("-", "")
    url = f"{BASE}/StatisticSearch/{api_key}/json/kr/1/100000/{STAT_CODE}/D/{start_c}/{end_c}/{item_code}"
    data = requests.get(url, timeout=60).json()
    if "StatisticSearch" not in data:
        raise EcosError("ECOS 시계열 조회 실패: %s" % str(data)[:200])
    out: dict[str, float] = {}
    for row in data["StatisticSearch"]["row"]:
        t = row["TIME"]  # YYYYMMDD
        value = row.get("DATA_VALUE")
        if not value:
            continue
        date = f"{t[:4]}-{t[4:6]}-{t[6:8]}"
        out[date] = float(value) / 100.0  # % → 소수 연율
    return out, item_name
