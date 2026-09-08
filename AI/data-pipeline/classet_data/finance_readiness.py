"""Run current backtest-input readiness audit, plus strict PIT cash and survivor guards."""
from __future__ import annotations
import argparse
from datetime import date, datetime, time, timedelta, timezone
from decimal import Decimal, localcontext, InvalidOperation
import hashlib
import json
from pathlib import Path
from .total_return import NotReady, require, build, checked_date

KST = timezone(timedelta(hours=9))

def evidence(row, sources, base):
    ids=row.get('sourceIds', [])
    require(bool(ids), 'SOURCE_EVIDENCE_MISSING')
    for identity in ids:
        source=sources.get(identity, {})
        require(source.get('sourceType') in {'OFFICIAL','LICENSED'} and bool(source.get('reference')), 'SOURCE_UNVERIFIED')
        target=Path(base)/source.get('path','')
        require(target.is_file(), 'SOURCE_FILE_MISSING')
        require(hashlib.sha256(target.read_bytes()).hexdigest()==source.get('sha256'), 'SOURCE_CHECKSUM_MISMATCH')

def cash_series(start, end, rows, sources, base):
    """Each calendar day's growth uses latest observed rate published before KST midnight."""
    start,end=date.fromisoformat(start),date.fromisoformat(end)
    require(start<end,'INVALID_RANGE')
    parsed=[]; seen=set()
    for row in rows:
        observed=date.fromisoformat(row['tradeDate'])
        require(row.get('publishedAt') is not None,'CASH_PUBLICATION_TIME_MISSING')
        published=datetime.fromisoformat(row['publishedAt'].replace('Z','+00:00'))
        require(published.tzinfo is not None,'CASH_PUBLICATION_TIMEZONE_MISSING')
        require(published.astimezone(KST).date()>=observed,'CASH_PUBLICATION_BEFORE_OBSERVATION')
        require(row.get('sourceCode')=='817Y002:010101000' and row.get('valueType')=='ANNUAL_RATE_PERCENT','CASH_SERIES_MISMATCH')
        require((observed,published) not in seen,'DUPLICATE_CASH_VINTAGE')
        seen.add((observed,published)); evidence(row,sources,base)
        rate=Decimal(str(row['value']))
        require(rate.is_finite() and rate > -36500,'INVALID_CASH_RATE')
        parsed.append((observed,published,rate))
    result=[{'date':start.isoformat(),'value':'1'}]
    with localcontext() as ctx:
        ctx.prec=36; index=Decimal(1); current=start+timedelta(days=1)
        while current<=end:
            cutoff=datetime.combine(current,time.min,KST)
            candidates=[row for row in parsed if row[1]<cutoff and row[0]<current]
            require(bool(candidates),'CASH_AVAILABLE_RATE_MISSING')
            selected=max(candidates,key=lambda row:(row[0],row[1]))
            require((current-selected[0]).days<=14,'CASH_RATE_STALE')
            index*=1+selected[2]/100/365
            result.append({'date':current.isoformat(),'value':str(index), 'rateObservationDate':selected[0].isoformat(), 'ratePublishedAt':selected[1].isoformat()})
            current+=timedelta(days=1)
    return result

def survivor(code,start,end,manifest,base):
    """Universe membership is versioned; do not infer IPO/delist from price gaps."""
    require(bool(manifest.get('universeVersion')),'UNIVERSE_VERSION_MISSING')
    asof=checked_date(manifest.get('asOfDate'))
    require(asof>=end,'UNIVERSE_SNAPSHOT_TOO_OLD')
    rows=[row for row in manifest.get('assets',[]) if row.get('code')==code]
    require(len(rows)==1,'UNIVERSE_ASSET_MISSING_OR_DUPLICATE')
    row=rows[0]; evidence(row,manifest.get('sources',{}),base)
    require(checked_date(row.get('listedAt'))<=start,'ASSET_LISTED_AFTER_START')
    require(row.get('currentlyListed') is True and row.get('delistedAt') is None,'ASSET_DELISTED')
    return {'status':'ELIGIBLE','universeVersion':manifest['universeVersion'],'asOfDate':asof}

def requested_equity(manifest, code, dates, base):
    require(manifest.get('code') == code, 'EQUITY_ASSET_MISMATCH')
    require(manifest.get('assetType') == ('ETF' if code == '069500' else 'STOCK'), 'EQUITY_TYPE_MISMATCH')
    require(manifest.get('tradingDates') == dates, 'EQUITY_REQUEST_CALENDAR_MISMATCH')
    return build(manifest, base)

def audit(root):
    root=Path(root); runs=[]
    for period in ('september-2025','five-years'):
        directory=root/period; blockers=[]; details={}
        def block(code,**fields): blockers.append({'code':code,**fields})
        normalized=directory/'normalized-selected.json'
        if not normalized.exists():
            block('NORMALIZED_INPUT_MISSING'); runs.append({'period':period,'status':'NOT_READY','blockers':blockers});continue
        data=json.loads(normalized.read_text(encoding='utf-8-sig')); dates=data['tradingDates']
        details['tradingDayCount']=len(dates)
        missing=sum(row.get('publishedAt') is None for row in data['cashRates'])
        details['cashObservationCount']=len(data['cashRates']);details['cashMissingPublicationTimeCount']=missing
        cash=directory/'verified-cash.json'
        if cash.exists():
            try:
                value=json.loads(cash.read_text(encoding='utf-8-sig'))
                cash_series(dates[0],dates[-1],value['records'],value['sources'],cash.parent)
            except (NotReady,ValueError,KeyError,TypeError,OSError,AttributeError,InvalidOperation) as exc: block(str(exc) if isinstance(exc,NotReady) else 'INVALID_CASH_MANIFEST')
        else: block('CASH_PUBLICATION_EVIDENCE_MISSING',missingObservationCount=missing,requiredFile=str(cash))
        universe=directory/'verified-universe.json'
        for code in ('069500','005930','005380'):
            item=directory/f'verified-equity-{code}.json'
            if not item.exists():
                block('TOTAL_RETURN_DATA_INCOMPLETE',assetCode=code,missing=['OFFICIAL_EX_DATE_INCOME_LEDGER','CORPORATE_ACTION_COVERAGE','NO_EVENT_COVERAGE_EVIDENCE'],requiredFile=str(item))
            else:
                try: requested_equity(json.loads(item.read_text(encoding='utf-8-sig')),code,dates,item.parent)
                except (NotReady,ValueError,KeyError,TypeError,OSError,AttributeError,InvalidOperation) as exc: block(str(exc) if isinstance(exc,NotReady) else 'INVALID_EQUITY_MANIFEST',assetCode=code)
            if not universe.exists(): block('UNIVERSE_EVIDENCE_MISSING',assetCode=code,requiredFile=str(universe))
            else:
                try: survivor(code,dates[0],dates[-1],json.loads(universe.read_text(encoding='utf-8-sig')),universe.parent)
                except (NotReady,ValueError,KeyError,TypeError,OSError,AttributeError,InvalidOperation) as exc: block(str(exc) if isinstance(exc,NotReady) else 'INVALID_UNIVERSE_MANIFEST',assetCode=code)
        # This auditor cannot promote a financial version until bond/gold and calendar deployment is validated.
        block('FINANCIAL_VERSION_DEPLOYMENT_UNVERIFIED',missing=['BOND_GOLD_COVERAGE','CALENDAR_SOURCE','IMMUTABLE_VERSION_MANIFEST'])
        runs.append({'period':period,'status':'NOT_READY','portfolioReady':False,'actualStartDate':dates[0],'actualEndDate':dates[-1],'details':details,'blockers':blockers})
    return {'schemaVersion':'financial-readiness.v1','status':'NOT_READY','runs':runs,'evidenceNote':'Checksums bind supplied evidence. They do not independently prove historical completeness or correctness.'}

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root',type=Path,default=Path(__file__).resolve().parents[1]/'output'/'backtest-validation')
    parser.add_argument('--output',type=Path)
    args=parser.parse_args(); report=audit(args.root)
    target=args.output or args.root/'financial-readiness.json';target.parent.mkdir(parents=True,exist_ok=True)
    target.write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
    print(json.dumps({'status':report['status'],'runs':[{'period':row['period'],'blockerCount':len(row['blockers'])} for row in report['runs']]}))
    return 0 # Successful audit; readiness is explicitly in the artifact.

if __name__=='__main__': raise SystemExit(main())
