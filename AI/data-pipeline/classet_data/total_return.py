"""Strict stock/ETF total-return series builder; no live-data completeness inference."""
from __future__ import annotations
import argparse
from datetime import date
from decimal import Decimal, localcontext
import hashlib
import json
from pathlib import Path

class NotReady(ValueError):
    pass

def require(ok, code):
    if not ok:
        raise NotReady(code)

def number(value):
    try:
        result = Decimal(str(value))
    except Exception:
        raise NotReady('INVALID_NUMBER') from None
    require(result.is_finite() and result > 0, 'INVALID_NUMBER')
    return result

def checked_date(value):
    try:
        require(date.fromisoformat(value).isoformat() == value, 'INVALID_DATE')
    except (TypeError, ValueError):
        raise NotReady('INVALID_DATE') from None
    return value

def build(data, base_dir):
    """Input must be a reviewed manifest. VERIFIED is a claim, hashes bind its evidence."""
    require(data.get('schemaVersion') == 'equity-total-return-input.v1', 'SCHEMA_VERSION_UNSUPPORTED')
    require(data.get('priceBasis') == 'RAW_CLOSE', 'PRICE_BASIS_UNSUPPORTED')
    require(data.get('currency') == 'KRW', 'CURRENCY_UNSUPPORTED')
    require(data.get('assetType') in {'STOCK', 'ETF'}, 'ASSET_TYPE_UNSUPPORTED')
    require(bool(data.get('code')), 'ASSET_CODE_MISSING')
    require(bool(data.get('financialDataVersion')), 'DATA_VERSION_MISSING')
    dates = data.get('tradingDates', [])
    require(len(dates) >= 2 and dates == sorted(set(dates)), 'INVALID_TRADING_CALENDAR')
    for day in dates:
        checked_date(day)
    sources = data.get('sources', {})
    require(bool(sources), 'SOURCE_EVIDENCE_MISSING')
    for source in sources.values():
        require(source.get('verificationStatus') == 'VERIFIED' and source.get('sourceType') in {'OFFICIAL', 'LICENSED'}, 'SOURCE_UNVERIFIED')
        require(bool(source.get('reference')) and bool(source.get('reviewedBy')), 'SOURCE_REVIEW_MISSING')
        path = Path(base_dir) / source.get('path', '')
        require(path.is_file(), 'SOURCE_FILE_MISSING')
        require(hashlib.sha256(path.read_bytes()).hexdigest() == source.get('sha256'), 'SOURCE_CHECKSUM_MISMATCH')
    def evidence(row):
        ids = row.get('sourceIds', [])
        require(bool(ids) and all(item in sources for item in ids), 'SOURCE_REFERENCE_MISSING')
    for kind in ('prices', 'incomeEvents', 'corporateActions', 'calendar', 'listing'):
        coverage = data.get('coverage', {}).get(kind, {})
        require(coverage.get('status') == 'COMPLETE', 'COVERAGE_INCOMPLETE:' + kind)
        begin, end = checked_date(coverage.get('from')), checked_date(coverage.get('through'))
        require(begin <= dates[0] and end >= dates[-1], 'COVERAGE_RANGE_INCOMPLETE:' + kind)
        evidence(coverage)
    require(checked_date(data.get('listedAt')) <= dates[0] and data.get('currentlyListed') is True and data.get('delistedAt') is None, 'UNIVERSE_INELIGIBLE')
    prices = {}
    for row in data.get('prices', []):
        day = checked_date(row.get('date'))
        require(day not in prices, 'DUPLICATE_PRICE_DATE')
        evidence(row)
        prices[day] = number(row.get('close'))
    require(set(prices) == set(dates), 'PRICE_CALENDAR_MISMATCH')
    dividends, splits, seen = {}, {}, set()
    for event in data.get('events', []):
        evidence(event)
        require(event.get('verificationStatus') == 'VERIFIED', 'EVENT_UNVERIFIED')
        identity = event.get('eventId')
        require(bool(identity) and identity not in seen, 'DUPLICATE_OR_MISSING_EVENT_ID')
        seen.add(identity)
        day = checked_date(event.get('exDate'))
        require(day in prices, 'EVENT_DATE_OUTSIDE_CALENDAR')
        kind = event.get('eventType')
        if kind == 'SPLIT':
            require(day not in splits, 'DUPLICATE_SPLIT_DATE')
            splits[day] = number(event.get('newSharesPerOldShare'))
        elif kind in {'CASH_DIVIDEND', 'ETF_DISTRIBUTION'}:
            require(kind == ('CASH_DIVIDEND' if data['assetType'] == 'STOCK' else 'ETF_DISTRIBUTION'), 'EVENT_ASSET_TYPE_MISMATCH')
            require(event.get('currency') == 'KRW' and event.get('shareBasis') == 'POST_ACTION_SHARES', 'EVENT_AMOUNT_BASIS_UNVERIFIED')
            require(day not in dividends, 'DUPLICATE_INCOME_DATE')
            for field in ('recordDate', 'paymentDate'):
                if event.get(field) is not None:
                    require(checked_date(event[field]) >= day, 'EVENT_DATE_ORDER_INVALID')
            dividends[day] = number(event.get('amountPerShare'))
        else:
            raise NotReady('CORPORATE_ACTION_UNSUPPORTED')
    with localcontext() as ctx:
        ctx.prec = 36
        index = Decimal(1)
        series = [{'date': dates[0], 'value': '1'}]
        for previous, day in zip(dates, dates[1:]):
            # Ex-date close entrants receive no pre-entry income. Payments are not counted again.
            index *= splits.get(day, Decimal(1)) * (prices[day] + dividends.get(day, Decimal(0))) / prices[previous]
            series.append({'date': day, 'value': str(index)})
    return {'status': 'READY', 'scope': 'SINGLE_EQUITY_SERIES_ONLY', 'portfolioReady': False,
            'code': data['code'], 'assetType': data['assetType'], 'currency': 'KRW',
            'valueType': 'TOTAL_RETURN_INDEX', 'financialDataVersion': data['financialDataVersion'],
            'calculationPolicyVersion': 'ex-date-reinvestment-raw-close-splits.v1',
            'policy': {'reinvestment': 'EX_DATE_CLOSE', 'fractionalUnits': True, 'fees': 0, 'taxes': 0,
                       'dividendShareBasis': 'POST_ACTION_SHARES', 'firstDateEntitlement': False},
            'daily': series}

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--input', required=True, type=Path)
    parser.add_argument('--output', required=True, type=Path)
    args = parser.parse_args()
    try:
        raw = args.input.read_bytes()
        result = build(json.loads(raw), args.input.parent)
        result['inputSha256'] = hashlib.sha256(raw).hexdigest()
    except (NotReady, OSError, ValueError, TypeError, KeyError, AttributeError) as exc:
        result = {'status': 'NOT_READY', 'portfolioReady': False,
                  'code': str(exc) if isinstance(exc, NotReady) else 'INVALID_INPUT'}
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding='utf-8')
    print(json.dumps({key: result[key] for key in ('status', 'portfolioReady')}))
    return 0 if result['status'] == 'READY' else 2

if __name__ == '__main__':
    raise SystemExit(main())
