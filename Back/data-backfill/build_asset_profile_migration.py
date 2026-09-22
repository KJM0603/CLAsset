"""종목 프로필(규모 + 분류) 스냅샷을 Flyway 마이그레이션 한 장으로 굽는다 (S15P21A607-219).

    .venv\\Scripts\\python build_asset_profile_migration.py
    .venv\\Scripts\\python build_asset_profile_migration.py --report out/asset_profile_report.md

왜 CSV 가 아니라 마이그레이션인가: 이 값은 가격 데이터 계약(asset_master · daily_price)에
속하지 않는 표시 전용 참조 데이터다. 계약 CSV 에 얹으면 financialDataVersion 과 SHA-256 이
바뀌어 전체 가격 데이터를 다시 반입해야 한다. 마이그레이션에 담으면 배포만으로 들어가고,
가격 데이터셋 재반입(asset_master TRUNCATE)과도 서로 간섭하지 않는다.

생성 결과는 레포에 커밋한다. 값을 갱신하려면 MIGRATION_NAME 을 다음 버전 번호로 바꿔
다시 실행한다 (이미 적용된 마이그레이션은 고치지 않는다).

--report 는 분류가 사람 눈에 맞는지 확인하기 위한 표다. 분류별 대표 종목을 규모 순으로
보여준다. 적재물이 아니므로 마이그레이션과 달리 레포에 커밋하지 않아도 된다.
"""
import argparse
import datetime as dt
import sys
from collections import defaultdict
from pathlib import Path

from collectors import asset_sector, asset_size, listing

MIGRATION_DIR = Path("..") / "src" / "main" / "resources" / "db" / "migration"
MIGRATION_NAME = "V15__asset_profile.sql"
# 이름으로 업종까지 쪼갤 수 있는지 살펴보는 것은 이 탭뿐이다. 리터럴로 적으면 분류표와 갈라진다.
SECTOR_THEME = asset_sector.ETF_CATEGORIES[2]

HEADER = """\
-- S15P21A607-219
-- 종목 선택 화면의 표시 전용 프로필 — 규모(정렬 기본값)와 분류(필터).
--
-- 목록은 ETF 300개 · 단일종목 782개를 한 번에 펼친다. 코드순·이름순으로는 사용자가
-- 실제로 담고 싶어 하는 주요 종목이 어디 있는지 알 수 없어, 300개를 끝까지 훑어야
-- KODEX 200 이 첫 줄에 있다는 것을 알게 된다. 규모 내림차순이면 상위 몇 줄로 닿고,
-- 분류 필터가 있으면 "금융주만" 같은 의도로 바로 좁힐 수 있다.
--
-- **표시 전용이다.** 백테스트 계산은 이 표를 읽지 않는다.
--
-- size_won: 단일종목은 시가총액, ETF 는 순자산총액. 원 단위.
-- category: 거르기 칩에 쓰는 값. **type 마다 어휘가 다르다.**
--   STOCK → WICS 대분류 {sector_count}개 (에너지·소재·산업재·…)
--   ETF   → 네이버 금융 ETF 탭 (국내 시장지수 · 국내 업종·테마 · 해외 주식)
--   ETF 는 바스켓이라 시장지수 상품에 업종이 아예 없다. 실측으로도 업종·테마 ETF 중
--   이름에서 업종이 잡히는 것은 {theme_hit_rate}% 뿐이고, 나머지는 ESG·주주환원·삼성그룹처럼
--   업종이 아니라 테마다. 한 축에 밀어넣으면 커버리지가 아니라 정확도가 깨진다.
-- industry: 단일종목의 WICS 소분류 {industry_count}종. 목록 한 줄에 그대로 보여준다.
--   대분류만 남기면 '반도체와반도체장비'처럼 쓸모 있는 이름을 버리게 된다. ETF 는 NULL.
--
-- WICS 는 FnGuide·한국거래소 업종 분류(GICS 와 층위가 같고 증권사 HTS 가 쓰는 그것)를 그대로
-- 가져온 것이다. ETF 는 네이버 금융 ETF 탭 코드로 가르되, 네이버 API 가 이름은 주지 않으므로
-- 표시 이름은 우리가 정한다. 탭이 실제로 가르는 축이 국내/해외라 이름에 그것을 드러냈다.
--
-- asset_master 를 참조하지 않는다(FK 없음). 가격 데이터셋을 다시 반입할 때
-- asset_master 가 TRUNCATE 되어도 이 표는 남고, 반대로 이 표를 갱신해도
-- 가격 데이터 계약의 SHA-256 은 그대로다. 조회는 symbol LEFT JOIN 이라
-- 양쪽에 없는 종목이 있어도 목록에서 사라지지 않는다.
--
-- 기준 시점이 분석 시작일이 아니라 단일 스냅샷인 이유: ETF 순자산총액은 과거 시점 값을
-- 공개 소스에서 구할 수 없다. 주식 시총만 과거로 맞추면 두 목록의 기준이 어긋난다.
-- 2015년 시작 구간에 {as_of} 시점 규모 순서를 보여주는 약한 룩어헤드가 남지만
-- 목록 정렬에만 닿고, 선택 차단 판정(계산 정책 §7)과 수익률 계산에는 닿지 않는다.
--
-- 생성: data-backfill/build_asset_profile_migration.py ({as_of} 실측, {stock_rows}종목 + {etf_rows}ETF)
-- 상위 종목: {top_stocks}
-- 상위 ETF: {top_etfs}

CREATE TABLE asset_profile (
    symbol   VARCHAR(30) PRIMARY KEY,
    type     VARCHAR(20) NOT NULL,
    size_won BIGINT      NOT NULL,
    category VARCHAR(40) NOT NULL,
    industry VARCHAR(60),
    as_of    DATE        NOT NULL,
    CONSTRAINT ck_asset_profile_type CHECK (type IN ('ETF', 'STOCK')),
    CONSTRAINT ck_asset_profile_positive CHECK (size_won > 0)
);

-- 필터는 항상 "한 유형 안에서 한 분류"라 두 컬럼이 곧 조회 순서다.
CREATE INDEX idx_asset_profile_type_category ON asset_profile (type, category);

COMMENT ON TABLE asset_profile IS '종목 선택 화면의 규모 정렬·분류 필터 값. 표시 전용이며 백테스트 계산에 쓰지 않는다';
COMMENT ON COLUMN asset_profile.symbol IS 'asset_master.symbol 과 같은 API code. FK 는 두지 않는다 (가격 데이터셋 재반입과 독립)';
COMMENT ON COLUMN asset_profile.size_won IS '단일종목은 시가총액, ETF 는 순자산총액. 원 단위';
COMMENT ON COLUMN asset_profile.category IS '거르기 칩 값. type 마다 어휘가 다르다. STOCK 은 WICS 대분류, ETF 는 네이버 금융 ETF 분류';
COMMENT ON COLUMN asset_profile.industry IS 'STOCK 의 WICS 소분류. 목록 한 줄에 표시한다. ETF 는 NULL';
COMMENT ON COLUMN asset_profile.as_of IS '규모·분류 수집 시점. 분석 시작일 기준이 아니다';

INSERT INTO asset_profile (symbol, type, size_won, category, industry, as_of) VALUES
"""


def main() -> int:
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(errors="replace")
    parser = argparse.ArgumentParser()
    parser.add_argument("--report", help="분류 검토용 표를 쓸 경로 (선택)")
    args = parser.parse_args()

    as_of = dt.date.today().isoformat()
    stocks = listing.kospi_stocks()
    etfs = listing.equity_etfs()
    stock_sizes = asset_size.stock_marcaps()
    etf_sizes = asset_size.etf_marcaps()
    industries = asset_sector.wics_industries({item["code"] for item in stocks})
    etf_kinds = asset_sector.etf_kinds()

    rows: list[dict] = []
    skipped: list[str] = []
    # KIND 상장법인목록은 같은 종목을 두 번 싣고 올 때가 있다 (2026-09-22 실측 846행 중 827개만 고유).
    # backfill.py 는 코드를 dict 키로 담아 모르고 지나가지만 여기는 PK 라 그대로 적재가 깨진다.
    seen: set[str] = set()
    for kind, universe, sizes in (("STOCK", stocks, stock_sizes), ("ETF", etfs, etf_sizes)):
        for item in universe:
            code = item["code"]
            if code in seen:
                continue
            size = sizes.get(code)
            industry = industries.get(code) if kind == "STOCK" else None
            category = (
                asset_sector.classify_sector(industry or "")
                if kind == "STOCK"
                else etf_kinds.get(code)
            )
            if size is None or category is None:
                reason = "규모 없음" if size is None else f"분류 없음({industry or '업종 미상'})"
                skipped.append(f"{kind} {code} {item['name']} — {reason}")
                continue
            seen.add(code)
            rows.append({"code": code, "type": kind, "size": size, "category": category,
                         "industry": industry, "name": item["name"]})

    if skipped:
        # 빠져도 목록에서 사라지지는 않는다 (LEFT JOIN) — 그래도 눈에 보이게 남긴다.
        print(f"프로필을 못 만든 종목 {len(skipped)}개:", file=sys.stderr)
        for line in skipped[:20]:
            print(f"  {line}", file=sys.stderr)

    stock_rows = sum(1 for row in rows if row["type"] == "STOCK")
    etf_rows = len(rows) - stock_rows
    if not stock_rows or not etf_rows:
        print("단일종목 또는 ETF 프로필을 하나도 못 만들었다. 소스를 확인하라.", file=sys.stderr)
        return 1

    theme_hits = [asset_sector.guess_etf_theme(row["name"]) for row in rows
                  if row["category"] == SECTOR_THEME]
    theme_rate = round(100 * sum(1 for t in theme_hits if t) / max(len(theme_hits), 1))

    values = ",\n".join(
        "    ('{code}', '{type}', {size}, '{category}', {industry}, DATE '{as_of}')".format(
            as_of=as_of, **{**row, "industry": _sql(row["industry"])})
        for row in rows)
    body = HEADER.format(
        as_of=as_of,
        industry_count=len({row['industry'] for row in rows if row['industry']}),
        sector_count=len({row['category'] for row in rows if row['type'] == 'STOCK'}),
        theme_hit_rate=theme_rate,
        stock_rows=stock_rows,
        etf_rows=etf_rows,
        top_stocks=_top(rows, "STOCK"),
        top_etfs=_top(rows, "ETF"),
    ) + values + ";\n"

    target = Path(__file__).resolve().parent / MIGRATION_DIR / MIGRATION_NAME
    target.write_text(body, encoding="utf-8", newline="\n")
    print(f"{target} 작성 — {stock_rows}종목 + {etf_rows}ETF (기준일 {as_of})")

    if args.report:
        report = Path(args.report)
        report.parent.mkdir(parents=True, exist_ok=True)
        report.write_text(_report(rows, as_of, theme_rate), encoding="utf-8", newline="\n")
        print(f"{report} 작성 — 분류 검토용")
    return 0


def _sql(value: str | None) -> str:
    """WICS 소분류에는 '섬유,의류,신발,호화품' 처럼 쉼표가 있지만 따옴표는 없다. 그래도 escape 한다."""
    return "NULL" if value is None else "'" + value.replace("'", "''") + "'"


def _won(size: int) -> str:
    if size >= 1_0000_0000_0000:
        return f"{size / 1_0000_0000_0000:,.1f}조"
    return f"{size / 1_0000_0000:,.0f}억"


def _top(rows: list[dict], kind: str, count: int = 3) -> str:
    """사람이 결과를 눈으로 확인할 수 있게 상위 몇 개를 이름과 함께 남긴다."""
    top = sorted((row for row in rows if row["type"] == kind), key=lambda row: -row["size"])[:count]
    return " · ".join(f"{row['name']} {_won(row['size'])}" for row in top)


def _report(rows: list[dict], as_of: str, theme_rate: int) -> str:
    """분류가 사람 눈에 맞는지 보려면 버킷 이름이 아니라 그 안에 뭐가 들었는지를 봐야 한다."""
    buckets: dict[tuple[str, str], list[dict]] = defaultdict(list)
    for row in rows:
        buckets[(row["type"], row["category"])].append(row)

    lines = [
        f"# 종목 분류 검토표 ({as_of} 기준)",
        "",
        "선택 화면의 거르기 칩 후보다. 분류별로 규모 상위 8개를 보여준다.",
        "단일종목은 WICS(FnGuide·한국거래소 업종 분류) 소분류를 받아 대분류로 접은 것이라,",
        "어색한 배치가 보이면 `collectors/asset_sector.py` 의 `WICS_SECTORS` 를 고치고 다시 생성한다.",
        "",
    ]
    for kind, label in (("STOCK", "단일종목 — WICS 대분류"), ("ETF", "ETF — 네이버 금융 분류")):
        entries = sorted(((key[1], items) for key, items in buckets.items() if key[0] == kind),
                         key=lambda entry: -len(entry[1]))
        lines += [f"## {label}", "",
                  f"{sum(len(items) for _, items in entries)}종목 · {len(entries)}개 분류", ""]
        for category, items in entries:
            items.sort(key=lambda row: -row["size"])
            lines += [f"### {category} ({len(items)}개)", ""]
            if kind == "STOCK":
                inside = defaultdict(list)
                for row in items:
                    inside[row["industry"]].append(row)
                summary = " · ".join(
                    f"{name} {len(members)}"
                    for name, members in sorted(inside.items(), key=lambda e: -len(e[1])))
                lines += [f"소분류: {summary}", ""]
            lines += [f"- {row['name']} `{row['code']}` · {_won(row['size'])}"
                      + (f" · {row['industry']}" if row["industry"] else "")
                      for row in items[:8]]
            lines.append("")

    lines += [
        f"## 참고 — {SECTOR_THEME} ETF 를 이름으로 업종까지 쪼개면",
        "",
        f"이름 키워드로 업종이 잡히는 비율은 **{theme_rate}%** 다. 스키마에는 넣지 않았다.",
        "안 잡히는 쪽이 커버리지 부족이 아니라 애초에 업종이 아닌 테마라, 억지로 넣으면 틀린 분류가 된다.",
        "",
    ]
    themed: dict[str, list[dict]] = defaultdict(list)
    unthemed: list[dict] = []
    for row in rows:
        if row["category"] != SECTOR_THEME:
            continue
        theme = asset_sector.guess_etf_theme(row["name"])
        (themed[theme] if theme else unthemed).append(row)
    for theme, items in sorted(themed.items(), key=lambda entry: -len(entry[1])):
        items.sort(key=lambda row: -row["size"])
        names = " · ".join(row["name"] for row in items[:4])
        lines.append(f"- **{theme}** ({len(items)}개) — {names}")
    lines += ["", f"### 업종으로 안 잡히는 {len(unthemed)}개 예시", ""]
    unthemed.sort(key=lambda row: -row["size"])
    lines += [f"- {row['name']} `{row['code']}` · {_won(row['size'])}" for row in unthemed[:20]]
    lines.append("")
    return "\n".join(lines)


if __name__ == "__main__":
    raise SystemExit(main())
