"""종목 규모 스냅샷을 Flyway 마이그레이션 한 장으로 굽는다 (S15P21A607-219).

    .venv\\Scripts\\python build_asset_size_migration.py

왜 CSV 가 아니라 마이그레이션인가: 이 값은 가격 데이터 계약(asset_master · daily_price)에
속하지 않는 표시 전용 참조 데이터다. 계약 CSV 에 얹으면 financialDataVersion 과 SHA-256 이
바뀌어 전체 가격 데이터를 다시 반입해야 한다. 마이그레이션에 담으면 배포만으로 들어가고,
가격 데이터셋 재반입(asset_master TRUNCATE)과도 서로 간섭하지 않는다.

생성 결과는 레포에 커밋한다. 값을 갱신하려면 이 스크립트를 다시 돌려 다음 버전 번호로
새 마이그레이션을 만든다 (이미 적용된 마이그레이션은 고치지 않는다).
"""
import datetime as dt
import sys
from pathlib import Path

from collectors import asset_size, listing

MIGRATION_DIR = Path("..") / "src" / "main" / "resources" / "db" / "migration"
MIGRATION_NAME = "V15__asset_size_ranking.sql"

HEADER = """\
-- S15P21A607-219
-- 종목 선택 화면의 기본 정렬 키 — 주식 시가총액 · ETF 순자산총액 (원 단위 스냅샷).
--
-- 목록은 ETF 300개 · 단일종목 782개를 한 번에 펼친다. 코드순·이름순으로는 사용자가
-- 실제로 담고 싶어 하는 주요 종목이 어디 있는지 알 수 없어, 300개를 끝까지 훑어야
-- KODEX 200 이 첫 줄에 있다는 것을 알게 된다. 규모 내림차순이면 상위 몇 줄로 닿는다.
--
-- **표시 순서 전용이다.** 백테스트 계산은 이 표를 읽지 않는다.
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
-- 생성: data-backfill/build_asset_size_migration.py ({as_of} 실측, {stock_rows}종목 + {etf_rows}ETF)
-- 상위 종목: {top_stocks}
-- 상위 ETF: {top_etfs}

CREATE TABLE asset_size (
    symbol   VARCHAR(30) PRIMARY KEY,
    type     VARCHAR(20) NOT NULL,
    size_won BIGINT      NOT NULL,
    as_of    DATE        NOT NULL,
    CONSTRAINT ck_asset_size_type CHECK (type IN ('ETF', 'STOCK')),
    CONSTRAINT ck_asset_size_positive CHECK (size_won > 0)
);

COMMENT ON TABLE asset_size IS '종목 선택 화면의 규모 정렬 키. 표시 전용이며 백테스트 계산에 쓰지 않는다';
COMMENT ON COLUMN asset_size.symbol IS 'asset_master.symbol 과 같은 API code. FK 는 두지 않는다 (가격 데이터셋 재반입과 독립)';
COMMENT ON COLUMN asset_size.size_won IS '주식은 시가총액, ETF 는 순자산총액. 원 단위';
COMMENT ON COLUMN asset_size.as_of IS '규모 수집 시점. 분석 시작일 기준이 아니다';

INSERT INTO asset_size (symbol, type, size_won, as_of) VALUES
"""


def main() -> int:
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(errors="replace")

    as_of = dt.date.today().isoformat()
    stocks = listing.kospi_stocks()
    etfs = listing.equity_etfs()
    stock_sizes = asset_size.stock_marcaps()
    etf_sizes = asset_size.etf_marcaps()

    rows: list[tuple[str, str, int]] = []
    missing: list[str] = []
    # KIND 상장법인목록은 같은 종목을 두 번 싣고 올 때가 있다 (2026-09-22 실측 842행 중 827개만 고유).
    # backfill.py 는 코드를 dict 키로 담아 모르고 지나가지만 여기는 PK 라 그대로 적재가 깨진다.
    seen: set[str] = set()
    for kind, universe, sizes in (("STOCK", stocks, stock_sizes), ("ETF", etfs, etf_sizes)):
        for item in universe:
            if item["code"] in seen:
                continue
            size = sizes.get(item["code"])
            if size is None:
                missing.append(f"{kind} {item['code']} {item['name']}")
                continue
            seen.add(item["code"])
            rows.append((item["code"], kind, size))

    if missing:
        # 누락은 치명적이지 않다 (LEFT JOIN 이라 목록 끝으로 밀릴 뿐) — 그래도 눈에 보이게 남긴다.
        print(f"규모를 못 구한 종목 {len(missing)}개:", file=sys.stderr)
        for line in missing[:20]:
            print(f"  {line}", file=sys.stderr)

    stock_rows = sum(1 for row in rows if row[1] == "STOCK")
    etf_rows = len(rows) - stock_rows
    if not stock_rows or not etf_rows:
        print("주식 또는 ETF 규모를 하나도 못 받았다. 소스를 확인하라.", file=sys.stderr)
        return 1

    values = ",\n".join(f"    ('{code}', '{kind}', {size}, DATE '{as_of}')" for code, kind, size in rows)
    body = HEADER.format(
        as_of=as_of,
        stock_rows=stock_rows,
        etf_rows=etf_rows,
        top_stocks=_top(rows, stocks, "STOCK"),
        top_etfs=_top(rows, etfs, "ETF"),
    ) + values + ";\n"

    target = Path(__file__).resolve().parent / MIGRATION_DIR / MIGRATION_NAME
    target.write_text(body, encoding="utf-8", newline="\n")
    print(f"{target} 작성 — {stock_rows}종목 + {etf_rows}ETF (기준일 {as_of})")
    return 0


def _top(rows: list[tuple[str, str, int]], universe: list[dict], kind: str, count: int = 3) -> str:
    """사람이 결과를 눈으로 확인할 수 있게 상위 몇 개를 이름과 함께 남긴다."""
    names = {item["code"]: item["name"] for item in universe}
    top = sorted((row for row in rows if row[1] == kind), key=lambda row: -row[2])[:count]
    return " · ".join(f"{names.get(code, code)} {size / 1_0000_0000_0000:.1f}조" for code, _, size in top)


if __name__ == "__main__":
    raise SystemExit(main())
