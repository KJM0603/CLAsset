"""종목 분류 — 선택 화면의 필터 축 (S15P21A607-219).

단일종목과 ETF는 같은 축으로 묶지 않는다. 단일종목은 업종이 하나로 정해지지만,
ETF는 바스켓이라 시장지수 상품에는 업종이 아예 없다. 실측으로도 업종·테마 ETF 225개 중
이름에서 업종이 잡히는 것은 절반이 못 되고(2026-09-22 실측 47%), 나머지는 ESG·주주환원·삼성그룹·KPOP처럼
업종이 아니라 테마다. 억지로 한 축에 밀어넣으면 커버리지가 아니라 정확도가 깨진다.

    단일종목 → WICS 업종. 소분류를 그대로 싣고, 필터용으로 대분류 10개까지 접는다
    ETF      → 네이버 금융 ETF 탭 (국내 시장지수 · 국내 업종·테마 · 해외 주식)

- WICS 는 FnGuide·한국거래소의 업종 분류이고 GICS 와 층위가 같다. 증권사 HTS 와 네이버
  금융이 쓰는 그 분류다. 우리가 만든 분류가 아니라 밖에서 쓰는 분류를 그대로 가져온다.
  종목별 소분류는 네이버 금융 업종 API 에서 받는다 (코스피 827종목 100% 매핑, 2026-09-22 실측).
- ETF 는 네이버 금융 ETF 탭으로 가른다. FinanceDataReader 의 ETF Category 가 그 탭 코드를
  그대로 쓰므로, 유니버스를 만드는 listing.py 와 같은 출처를 보게 된다. **탭 코드는 네이버
  것이지만 표시 이름은 우리가 정한다** — 네이버 API 가 이름은 주지 않는다.

KSIC(KIND 업종)를 쓰지 않는 이유: 125종을 우리 손으로 접어야 하는데, 그 결과가 시장에서
쓰는 분류와 어긋났다. 화장품이 화학으로, 반도체 장비가 기계로, 선박 정비가 건설로 갔다.
지주회사를 업종과 무관하게 '기타 금융업'으로 묶는 것도 따로 보정해야 했다. WICS 는
실질 사업 기준이라 이런 보정이 필요 없다 (SK스퀘어 → 반도체와반도체장비).
"""
import re
import sys
import time

import requests

from . import listing

NAVER_API = "https://m.stock.naver.com/api/stocks"
NAVER_HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Classet-backfill/1.0",
    "Referer": "https://m.stock.naver.com/",
}
# 수집 예절: 업종당 한 번씩만 호출한다 (종목당 호출이 아니다).
REQUEST_DELAY_SEC = 0.2
PAGE_SIZE = 100

# 분류되지 않은 종목이 모이는 자리라 업종으로 쓸 수 없다. 코스피 유니버스에는 걸리지 않는다.
UNCLASSIFIED_GROUP = "기타"

# WICS 소분류 → 대분류 10개. 공개된 WICS/GICS 층위를 그대로 옮긴 것이며 우리 판단이 아니다.
# 이름만으로는 갈리지 않는 것들(전기장비/전기제품/전자제품/전자장비와기기)은 구성종목으로 확인했다.
WICS_SECTORS: dict[str, str] = {
    # 에너지
    "석유와가스": "에너지",
    "에너지장비및서비스": "에너지",
    # 소재
    "화학": "소재",
    "철강": "소재",
    "비철금속": "소재",
    "포장재": "소재",
    "종이와목재": "소재",
    "건축자재": "소재",
    # 산업재
    "건설": "산업재",
    "조선": "산업재",
    "기계": "산업재",
    "전기장비": "산업재",          # 엘에스일렉트릭·효성중공업·HD현대일렉트릭 (전력기기)
    "전기제품": "산업재",          # LG에너지솔루션·삼성SDI·엘앤에프 (2차전지)
    "복합기업": "산업재",          # 삼성물산·두산·LG·한화 (지주·복합)
    "우주항공과국방": "산업재",
    "상업서비스와공급품": "산업재",
    "무역회사와판매업체": "산업재",
    "항공화물운송과물류": "산업재",
    "항공사": "산업재",
    "해운사": "산업재",
    "도로와철도운송": "산업재",
    "운송인프라": "산업재",
    "건축제품": "산업재",
    # 경기관련소비재
    "자동차": "경기관련소비재",
    "자동차부품": "경기관련소비재",
    "섬유,의류,신발,호화품": "경기관련소비재",
    "백화점과일반상점": "경기관련소비재",
    "호텔,레스토랑,레저": "경기관련소비재",
    "가구": "경기관련소비재",
    "가정용기기와용품": "경기관련소비재",   # 코웨이·쿠쿠홀딩스·경동나비엔
    "전자제품": "경기관련소비재",           # LG전자 (가전)
    "레저용장비와제품": "경기관련소비재",
    "교육서비스": "경기관련소비재",
    "전문소매": "경기관련소비재",
    "판매업체": "경기관련소비재",
    "인터넷과카탈로그소매": "경기관련소비재",
    "다각화된소비자서비스": "경기관련소비재",
    "문구류": "경기관련소비재",
    # 필수소비재
    "식품": "필수소비재",
    "음료": "필수소비재",
    "담배": "필수소비재",
    "화장품": "필수소비재",
    "가정용품": "필수소비재",
    "식품과기본식료품소매": "필수소비재",
    # 건강관리
    "제약": "건강관리",
    "생물공학": "건강관리",
    "건강관리장비와용품": "건강관리",
    "건강관리업체및서비스": "건강관리",
    "생명과학도구및서비스": "건강관리",
    "건강관리기술": "건강관리",
    # 금융 — WICS 는 부동산을 금융 안에 둔다 (GICS 가 2016년 분리한 것과 다르다)
    "은행": "금융",
    "증권": "금융",
    "손해보험": "금융",
    "생명보험": "금융",
    "카드": "금융",
    "기타금융": "금융",
    "창업투자": "금융",
    "부동산": "금융",
    # IT
    "반도체와반도체장비": "IT",
    "전자장비와기기": "IT",              # 삼성전기·LG이노텍 (전자부품)
    "디스플레이장비및부품": "IT",
    "디스플레이패널": "IT",
    "IT서비스": "IT",
    "소프트웨어": "IT",
    "컴퓨터와주변기기": "IT",
    "핸드셋": "IT",
    "통신장비": "IT",
    "사무용전자제품": "IT",
    # 커뮤니케이션서비스
    "무선통신서비스": "커뮤니케이션서비스",
    "다각화된통신서비스": "커뮤니케이션서비스",
    "양방향미디어와서비스": "커뮤니케이션서비스",   # NAVER·카카오
    "방송과엔터테인먼트": "커뮤니케이션서비스",
    "게임엔터테인먼트": "커뮤니케이션서비스",
    "광고": "커뮤니케이션서비스",
    "출판": "커뮤니케이션서비스",
    # 유틸리티
    "전기유틸리티": "유틸리티",
    "가스유틸리티": "유틸리티",
    "복합유틸리티": "유틸리티",
}

# 네이버 금융 ETF 탭 코드 → 화면에 보일 이름.
#
# 탭이 실제로 가르는 축은 국내/해외다 (2026-09-22 실측: 탭 4 의 379개 중 294개가 해외 종목명,
# 탭 1·2 는 사실상 국내뿐). 그래서 이름에 국내/해외를 드러낸다. 그냥 '시장대표'라고 하면
# TIGER 미국S&P500 도 시장대표 ETF 인데 그 자리에 없어 어긋난다.
#
# listing.ETF_EQUITY_CATEGORIES 와 따로 두는 이유: 그쪽 이름은 asset_master.description 으로
# 들어가는 가격 데이터 계약이라, 바꾸면 SHA-256 과 financialDataVersion 이 바뀌어 전체
# 재적재가 필요하다. 표시 전용인 이 표는 계약과 무관하게 이름을 고칠 수 있다.
ETF_CATEGORIES = {1: "국내 시장지수", 2: "국내 업종·테마", 4: "해외 주식"}
assert ETF_CATEGORIES.keys() == listing.ETF_EQUITY_CATEGORIES.keys(), (
    "주식형으로 보는 ETF 탭 코드는 유니버스(listing.py)와 같아야 한다")


def wics_industries(required_codes: set[str]) -> dict[str, str]:
    """종목 코드 → WICS 소분류. 업종 목록을 받고 업종마다 구성종목을 펼친다.

    :param required_codes: 반드시 채워야 하는 코드. 목록 조회에서 새어 나간 것을 종목별로 메운다
    """
    groups = _industry_groups()
    name_by_no = {group["no"]: group["name"] for group in groups}

    out: dict[str, str] = {}
    for no, name in name_by_no.items():
        if name == UNCLASSIFIED_GROUP:
            continue
        for code in _industry_members(no):
            out[code] = name

    # 업종 목록·구성종목은 등락률 순으로 정렬돼 내려오므로, 페이지를 넘기는 사이 순서가 바뀌면
    # 종목이 새어 나간다. 호출할 때마다 빠지는 종목이 달라져 산출물이 재현되지 않으므로,
    # 우리가 쓰는 종목만큼은 종목별 조회로 메워 빈 곳을 없앤다.
    for code in sorted(required_codes - out.keys()):
        name = name_by_no.get(_industry_no_of(code))
        if name and name != UNCLASSIFIED_GROUP:
            out[code] = name
    return out


def _industry_groups() -> list[dict]:
    groups: dict[int, dict] = {}
    # 같은 이유로 업종 목록 자체도 한 번의 훑기로는 다 못 받을 수 있다. 여러 번 훑어 합친다.
    for _ in range(3):
        for page in range(1, 10):
            response = requests.get(
                f"{NAVER_API}/industry", params={"page": page, "pageSize": 50},
                headers=NAVER_HEADERS, timeout=30)
            # 마지막 페이지를 넘어서면 404 와 빈 본문이 온다. 개수를 미리 알 수 없어 이걸로 끊는다.
            if response.status_code != 200 or not response.text.strip():
                break
            page_groups = response.json().get("groups", [])
            if not page_groups:
                break
            groups.update({group["no"]: group for group in page_groups})
            time.sleep(REQUEST_DELAY_SEC)
    if not groups:
        raise RuntimeError("네이버 금융 업종 목록을 받지 못했다")
    return list(groups.values())


def _industry_no_of(code: str) -> int | None:
    response = requests.get(
        f"https://m.stock.naver.com/api/stock/{code}/integration",
        headers=NAVER_HEADERS, timeout=30)
    time.sleep(REQUEST_DELAY_SEC)
    if response.status_code != 200:
        return None
    raw = response.json().get("industryCode")
    return int(raw) if raw and str(raw).isdigit() else None


def _industry_members(group_no: int) -> list[str]:
    """구성종목을 끝까지 펼친다. 한 페이지라도 놓치면 그 종목은 분류 없이 목록 끝으로 밀리므로,
    조용히 빠지지 않게 응답 상태와 totalCount 를 확인한다."""
    codes: list[str] = []
    expected: int | None = None
    for page in range(1, 40):
        response = requests.get(
            f"{NAVER_API}/industry/{group_no}", params={"page": page, "pageSize": PAGE_SIZE},
            headers=NAVER_HEADERS, timeout=30)
        response.raise_for_status()
        payload = response.json()
        expected = payload.get("totalCount", expected)
        stocks = payload.get("stocks", [])
        codes += [str(stock["itemCode"]).strip() for stock in stocks]
        if len(stocks) < PAGE_SIZE:
            break
        time.sleep(REQUEST_DELAY_SEC)
    time.sleep(REQUEST_DELAY_SEC)
    # 정렬이 흔들려 덜 받아도 여기서 끊지 않는다. 우리가 쓰는 종목의 빈 곳은
    # wics_industries() 가 종목별 조회로 메우고, 나머지는 애초에 쓰지 않는다.
    if expected is not None and len(codes) != expected:
        print(f"[wics] 업종 {group_no}: {expected}개 중 {len(codes)}개만 받았다", file=sys.stderr)
    return codes


def classify_sector(industry: str) -> str | None:
    """WICS 소분류를 대분류로 접는다. 표에 없으면 None (호출부가 눈에 보이게 남긴다)."""
    return WICS_SECTORS.get(industry)


def etf_kinds() -> dict[str, str]:
    """ETF 코드 → 상품 유형. 주식형만 담기므로 listing.equity_etfs() 와 같은 집합이다."""
    import FinanceDataReader as fdr

    df = fdr.StockListing("ETF/KR")
    out: dict[str, str] = {}
    for _, row in df.iterrows():
        category = int(row["Category"]) if str(row["Category"]).isdigit() else -1
        if category not in ETF_CATEGORIES:
            continue
        code = str(row["Symbol"]).strip().zfill(6)
        if re.fullmatch(r"\d{6}", code):
            out[code] = ETF_CATEGORIES[category]
    return out


# 국내 업종·테마 ETF 안에서 이름으로 업종이 잡히는 비율을 보기 위한 참고용 규칙이다.
# 스키마에는 넣지 않는다 — 절반 넘게 안 잡히고, 안 잡히는 쪽이 업종이 아닌 테마이기 때문이다.
ETF_THEME_RULES: list[tuple[str, str]] = [
    ("반도체·전자", r"반도체|전자|디스플레이"),
    ("IT·소프트웨어", r"AI|인공지능|소프트웨어|인터넷|게임|테크|클라우드|데이터"),
    ("2차전지·친환경", r"2차전지|이차전지|배터리|친환경|태양광|수소|전기차"),
    ("헬스케어", r"바이오|헬스케어|제약|의료"),
    ("금융", r"은행|증권|보험|금융|리츠"),
    ("자동차", r"자동차|모빌리티|자율주행"),
    ("산업재·기계", r"조선|방산|우주|항공|기계|건설|인프라|원자력"),
    ("소비재·유통", r"소비재|유통|리테일|식품|화장품"),
    ("에너지·소재", r"에너지|철강|화학|원자재|구리|리튬"),
]


def guess_etf_theme(name: str) -> str | None:
    for theme, pattern in ETF_THEME_RULES:
        if re.search(pattern, name, re.IGNORECASE):
            return theme
    return None
