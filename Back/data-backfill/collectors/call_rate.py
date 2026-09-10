"""현금 금리: 한국은행 ECOS 콜금리(1일, 전체거래) 일별 금리 (API v6 10.2 팀 합의).

통계코드 817Y002(시장금리·일별) / 항목코드 010101000. 항목코드를 이름 탐색 없이 고정한다 —
ECOS가 항목명을 바꿔도 시계열이 바뀌면 안 되고, 다른 항목(CD·국고채)이 잘못 잡히면 안 된다.
API 키: 환경변수 ECOS_API_KEY 또는 --ecos-key. https://ecos.bok.or.kr 에서 무료 발급.
반환: {date: 연율 소수} (예: 2.50% → 0.0250). ECOS는 연%로 주므로 여기서 /100 한다 —
DB cash_rate 는 연율 소수 + CHECK (< 1) 이라 % 그대로 넣으면 적재가 거절된다.
"""
import requests

import config

BASE = "https://ecos.bok.or.kr/api"
PAGE_SIZE = 100_000  # 일별 12년치 ≈ 4,300행. 한 페이지에 다 들어온다


class EcosError(RuntimeError):
    pass


def fetch(api_key: str, start: str, end: str) -> tuple[dict[str, float], str]:
    start_c = start.replace("-", "")
    end_c = end.replace("-", "")
    url = (f"{BASE}/StatisticSearch/{api_key}/json/kr/1/{PAGE_SIZE}/"
           f"{config.ECOS_CASH_STAT_CODE}/D/{start_c}/{end_c}/{config.ECOS_CASH_ITEM_CODE}")
    data = requests.get(url, timeout=60).json()
    if "StatisticSearch" not in data:
        raise EcosError("ECOS 시계열 조회 실패: %s" % str(data)[:200])
    body = data["StatisticSearch"]
    total = int(body.get("list_total_count", 0))
    if total > PAGE_SIZE:
        raise EcosError(f"ECOS 응답 {total}행이 한 페이지({PAGE_SIZE})를 넘습니다 — 페이지 처리 필요")

    out: dict[str, float] = {}
    item_name = config.ECOS_CASH_ITEM_NAME
    for row in body["row"]:
        # 응답이 요청한 항목인지 행마다 확인한다. 통계표 구조가 바뀌어 다른 항목이 섞이면 즉시 실패
        if row.get("STAT_CODE") != config.ECOS_CASH_STAT_CODE or row.get("ITEM_CODE1") != config.ECOS_CASH_ITEM_CODE:
            raise EcosError("요청하지 않은 항목이 응답에 섞였습니다: %s / %s"
                            % (row.get("STAT_CODE"), row.get("ITEM_CODE1")))
        item_name = row.get("ITEM_NAME1") or item_name
        t = row["TIME"]  # YYYYMMDD
        value = row.get("DATA_VALUE")
        if not value:
            continue
        date = f"{t[:4]}-{t[4:6]}-{t[6:8]}"
        out[date] = float(value) / 100.0  # % → 소수 연율
    if not out:
        raise EcosError("ECOS 응답에 유효한 콜금리 행이 없습니다")
    return out, item_name
