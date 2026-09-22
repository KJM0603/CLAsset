"""종목 분류 — 선택 화면의 필터 축 (S15P21A607-219).

단일종목과 ETF는 같은 축으로 묶지 않는다. 단일종목은 업종이 하나로 정해지지만,
ETF는 바스켓이라 시장대표 상품에는 업종이 아예 없다. 실측으로도 섹터·테마 ETF 225개 중
이름에서 업종이 잡히는 것은 42%뿐이고, 나머지는 ESG·주주환원·삼성그룹·KPOP처럼
업종이 아니라 테마다. 억지로 한 축에 밀어넣으면 커버리지가 아니라 정확도가 깨진다.

    단일종목 → KIND 업종(KSIC 125종)을 14개 대분류로 묶은 값
    ETF      → 상품 유형 (시장대표 · 섹터·테마 · 해외주식)

KIND 업종은 `listing.kospi_stocks()` 의 description 에서 떼어낼 수 없다. `_clean` 이
쉼표를 ` · ` 로 바꾸는 탓에 "시멘트, 석회, 플라스터 및 그 제품 제조업" 이 주요제품과
구분되지 않는다. 그래서 여기서 원본 업종 필드를 다시 읽는다.
"""
import io
import re

import pandas as pd
import requests

from . import listing

# KSIC 업종명 → 대분류. 위에서부터 먼저 걸리는 규칙을 쓰므로 **순서가 곧 우선순위다**.
# 좁은 규칙(자동차 판매업)이 넓은 규칙(도매업)보다 위에 있어야 한다.
SECTOR_RULES: list[tuple[str, str]] = [
    # 반도체·전자 — KRX 업종 분류의 "전기전자"에 대응한다. 이차전지도 여기에 둔다
    ("반도체·전자", r"반도체|전자부품|컴퓨터 및 주변장치|영상 및 음향기기|통신 및 방송 장비"
                   r"|일차전지|가정용 기기|전구 및 조명|측정"),
    ("IT·소프트웨어", r"컴퓨터 프로그래밍|소프트웨어|자료처리|기타 정보 서비스업|연구개발업"),
    ("통신·미디어", r"전기 통신업|방송업|영화|광고업|서적|오디오물"),
    ("헬스케어", r"의약품|의약물질|의료용 기기|의료용품"),
    ("금융", r"금융업|금융 지원|보험|은행|신탁업"),
    ("자동차", r"자동차"),
    ("건설·부동산", r"건설업|공사업|건축기술|부동산"),
    ("철강·금속", r"1차 철강|1차 비금속|1차 비철금속|금속 주조업|구조용 금속제품|금속 가공제품|귀금속"),
    ("에너지·유틸리티", r"석유 정제품|연료용 가스|전기업|증기|연료 소매업"),
    ("화학·소재", r"화학|플라스틱|고무제품|화학섬유|비료|펄프|종이|시멘트|내화|유리|비금속 광물"),
    # 산업재·기계 — 완성차·선박·항공기 같은 운송장비와 산업용 기계를 함께 둔다
    ("산업재·기계", r"목적용 기계|전동기|절연선|선박 및 보트|항공기|운송장비|무기 및 총포탄"
                  r"|기타 전기장비|기계 및 장비 임대업"),
    ("운송·물류", r"운송업|운송관련 서비스업"),
    # 소비재·유통 — 식음료·의류·생활용품 제조와 도소매를 한 묶음으로 본다
    ("소비재·유통", r"식품|곡물가공품|도축|수산물|낙농제품|사료|떡|음료|담배|어로 어업"
                  r"|봉제의복|직물|방적|섬유|가죽|신발|가구|악기|나무제품|제재 및 목재"
                  r"|소매업|도매업|상품 중개업|개인 및 가정용품 임대업"),
    ("서비스·기타", r"경영 컨설팅|사업지원|경비|교육기관|오락|스포츠|여행사|숙박|개인 서비스업"),
]

# ETF 상품 유형 — listing.ETF_EQUITY_CATEGORIES 와 같은 값을 쓴다.
ETF_CATEGORIES = dict(listing.ETF_EQUITY_CATEGORIES)


# KSIC 는 지주회사를 업종과 무관하게 "기타 금융업"으로 묶는다. 그대로 두면 금융 버킷 67개가
# SK스퀘어(153조)·HD현대·LG·GS·롯데지주로 채워져, 금융주를 보려는 사용자가 원하는 것을 못 본다.
# 회사명·주요제품에 금융 영업의 흔적이 있으면 금융으로 두고, 없으면 지주회사로 가른다.
# 회사 목록을 박아 넣지 않으므로 신규 지주사가 생겨도 규칙이 그대로 돈다.
HOLDING_INDUSTRY = "기타 금융업"
FINANCIAL_SIGNAL = re.compile(
    r"금융|은행|카드|캐피탈|증권|생명|화재|손해보험|저축|리스|신용|자산운용|투자매매")


def classify_sector(industry: str, name: str = "", product: str = "") -> str | None:
    """KSIC 업종명을 대분류로 접는다. 어느 규칙에도 안 걸리면 None (호출부가 눈에 보이게 남긴다).

    :param name: 회사명. 업종만으로 가를 수 없는 지주회사 판정에 쓴다
    :param product: KIND 주요제품. 같은 용도
    """
    if industry == HOLDING_INDUSTRY:
        return "금융" if FINANCIAL_SIGNAL.search(f"{name} {product}") else "지주회사"
    for sector, pattern in SECTOR_RULES:
        if re.search(pattern, industry):
            return sector
    return None


def kospi_industries() -> dict[str, tuple[str, str]]:
    """코스피 종목 코드 → (KIND 업종 원본, 주요제품)."""
    resp = requests.get(listing.KIND_URL, headers=listing.UA, timeout=90)
    resp.raise_for_status()
    df = pd.read_html(io.StringIO(resp.content.decode("cp949")))[0]

    out: dict[str, tuple[str, str]] = {}
    for _, row in df.iterrows():
        code = str(row["종목코드"]).strip()
        if code.isdigit():
            code = code.zfill(6)
        if not re.fullmatch(r"\d{6}", code):
            continue
        industry = str(row.get("업종", "")).strip()
        product = str(row.get("주요제품", "")).strip()
        if industry and industry != "nan":
            out[code] = (industry, "" if product == "nan" else product)
    return out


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


# 섹터·테마 ETF 안에서 이름으로 업종이 잡히는 비율을 보기 위한 참고용 규칙이다.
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
