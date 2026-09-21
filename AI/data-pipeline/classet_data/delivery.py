"""Offline file handoff and filesystem receipt demo; never connects to service DB."""
from __future__ import annotations

import argparse
from datetime import date, datetime, timezone
from importlib.resources import files
import json
import os
from pathlib import Path
import re
from urllib.parse import parse_qsl, urlsplit
import uuid

from jsonschema import Draft202012Validator, FormatChecker
from classet_news.publisher import finalize_for_publication
from .storage import digest

NAMES = {'manifest.json', 'manifest.sha256', 'issues.json'}


class DeliveryError(ValueError):
    pass


def require(ok, code):
    if not ok:
        raise DeliveryError(code)


def encoded(value):
    return (json.dumps(value, ensure_ascii=False, sort_keys=True, indent=2, allow_nan=False) + '\n').encode('utf-8')


def read_json(raw):
    def pairs(items):
        result = {}
        for key, value in items:
            require(key not in result, 'DUPLICATE_JSON_KEY')
            result[key] = value
        return result
    return json.loads(raw, object_pairs_hook=pairs, parse_constant=lambda _: (_ for _ in ()).throw(DeliveryError('NON_FINITE_JSON')))


def validate_schema(value, resource_name, error_code):
    schema = json.loads(files('classet_data').joinpath(resource_name).read_text(encoding='utf-8'))
    errors = list(Draft202012Validator(schema, format_checker=FormatChecker()).iter_errors(value))
    require(not errors, error_code)


def text(value):
    require(isinstance(value, str) and bool(value.strip()), 'STRING_REQUIRED')


def timestamp(value):
    parsed = datetime.fromisoformat(value.replace('Z', '+00:00'))
    require(parsed.tzinfo is not None and parsed <= datetime.now(timezone.utc), 'INVALID_TIMESTAMP')


def safe_url(value):
    parsed = urlsplit(value)
    require(parsed.scheme in {'http', 'https'} and parsed.hostname and not parsed.username and not parsed.password, 'UNSAFE_SOURCE_URL')
    forbidden = {'api_key', 'apikey', 'key', 'token', 'access_token', 'crtfc_key', 'authkey', 'authorization', 'signature'}
    require(not any(key.lower() in forbidden for key, _ in parse_qsl(parsed.query)), 'SECRET_QUERY_PARAMETER')


def public_snapshot(snapshot):
    """Strict public field allowlist plus cross-reference and date validation."""
    validate_schema(snapshot, 'issue-payload-schema-v2.json', 'ISSUE_PAYLOAD_SCHEMA_INVALID')
    text(snapshot['issueDataVersion']); timestamp(snapshot['generatedAt'])
    seen, sources = set(), {}
    for issue in snapshot['issues']:
        identity = issue['issueId']
        require(identity not in seen, 'INVALID_OR_DUPLICATE_ISSUE_ID')
        seen.add(identity); text(issue['title'])
        require(re.search('[가-힣]', issue['title']), 'KOREAN_TITLE_REQUIRED')
        start, end = date.fromisoformat(issue['eventStartDate']), date.fromisoformat(issue['eventEndDate'])
        require(start <= end <= datetime.now(timezone.utc).date(), 'INVALID_EVENT_PERIOD')
        local_sources = set()
        for source in issue['sources']:
            for key in ('sourceId','publisher','title'): text(source[key])
            safe_url(source['url']); timestamp(source['publishedAt'])
            require(source['sourceId'] not in local_sources, 'DUPLICATE_SOURCE_ID')
            local_sources.add(source['sourceId'])
            require(source['sourceId'] not in sources or sources[source['sourceId']] == source, 'SOURCE_ID_CONFLICT')
            sources[source['sourceId']] = source
        for fact in issue['confirmedFacts']:
            text(fact['text'])
            require(re.search('[가-힣]', fact['text']), 'KOREAN_FACT_REQUIRED')
            require(set(fact['sourceIds']) <= local_sources, 'FACT_SOURCE_REFERENCE_INVALID')
        for impact in issue['possibleImpactPaths']:
            text(impact['text'])
            require(set(impact['relatedAssets']) <= set(issue['relatedAssets']), 'IMPACT_ASSET_INVALID')
    return [{k:v for k,v in sources[key].items() if k != 'title'} for key in sorted(sources)]


def handoff_snapshot(draft, published_snapshot):
    """Build the evidence-rich v2 handoff without exposing article bodies or quotes."""
    draft_by_id = {issue.get('issueId'): issue for issue in draft.get('issues', []) if isinstance(issue, dict)}
    issues = []
    for published in published_snapshot['issues']:
        source = draft_by_id.get(published['issueId'])
        require(isinstance(source, dict), 'PUBLISHED_DRAFT_NOT_FOUND')
        for key in ('eventType', 'eventScope', 'extractorVersion'):
            text(source.get(key))
        require(source.get('semanticReviewPassed') is True, 'SEMANTIC_REVIEW_REQUIRED')
        selection = source.get('selection')
        require(isinstance(selection, dict), 'SELECTION_REQUIRED')
        score = selection.get('score')
        require(type(score) in (int, float) and 0 <= score <= 1, 'SCORE_INVALID')
        issues.append({
            'issueId': published['issueId'],
            'title': published['title'],
            'eventType': source['eventType'],
            'eventStartDate': published['eventStartDate'],
            'eventEndDate': published['eventEndDate'],
            'eventScope': source['eventScope'],
            'score': score,
            # How large the event was, as measured upstream.  ``score`` is the
            # extraction confidence and must not stand in for it: across the
            # 2020 year it took only five distinct values, two of which covered
            # 73% of the issues, so ordering by it falls through to the issue
            # id -- a hash -- and the screen showed a two-publisher story above
            # the month's only confirmed burst.
            **({'ranking': published['ranking']} if published.get('ranking') else {}),
            'confirmedFacts': published['confirmedFacts'],
            'sources': published['sources'],
            'macroVariables': published['macroVariables'],
            'affectedIndustries': published['affectedIndustries'],
            'relatedAssets': published['relatedAssets'],
            'possibleImpactPaths': published['possibleImpactPaths'],
            'uncertainties': published['uncertainties'],
            'verification': {
                'extractorVersion': source['extractorVersion'],
                'semanticReviewPassed': True,
                'method': 'AUTOMATED_EVIDENCE_CHECK',
                'publicationStatus': 'PUBLISHED',
            },
        })
    snapshot = {
        'schemaVersion': 'classet-issue-payload.v2',
        'issueDataVersion': published_snapshot['issueDataVersion'],
        'generatedAt': published_snapshot['generatedAt'],
        'issues': issues,
    }
    public_snapshot(snapshot)
    return snapshot


def validate(directory, *, allow_fixtures=False):
    directory = Path(directory)
    require(directory.is_dir() and not directory.is_symlink(), 'BUNDLE_DIRECTORY_INVALID')
    require({p.name for p in directory.iterdir()} == NAMES, 'BUNDLE_FILES_INVALID')
    for name in NAMES:
        path = directory / name
        require(path.is_file() and not path.is_symlink() and path.stat().st_size <= 50_000_000, 'BUNDLE_FILE_INVALID')
    raw_manifest = (directory/'manifest.json').read_bytes()
    checksum = (directory/'manifest.sha256').read_text(encoding='ascii').strip()
    require(re.fullmatch('[a-f0-9]{64}', checksum) and digest(raw_manifest) == checksum, 'MANIFEST_CHECKSUM_MISMATCH')
    manifest = read_json(raw_manifest)
    validate_schema(manifest, 'manifest-schema-v2.json', 'MANIFEST_SCHEMA_INVALID')
    require(allow_fixtures or not manifest['synthetic'], 'FIXTURE_NOT_FOR_SERVICE')
    require(manifest['synthetic'] == (manifest['coverage']['discoveryMethod'] == 'SYNTHETIC_FIXTURE'), 'FIXTURE_CLASSIFICATION_MISMATCH')
    require(not manifest['coverage']['complete'] or manifest['coverage']['discoveryMethod'] == 'GDELT', 'COVERAGE_CLAIM_INVALID')
    timestamp(manifest['generatedAt'])
    period = manifest['coverage']
    require(date.fromisoformat(period['startDate']) <= date.fromisoformat(period['endDate']), 'COVERAGE_PERIOD_INVALID')
    descriptor = manifest['files'][0]
    payload = (directory/descriptor['name']).read_bytes()
    require(len(payload) == descriptor['bytes'] and digest(payload) == descriptor['sha256'], 'PAYLOAD_CHECKSUM_MISMATCH')
    snapshot = read_json(payload)
    sources = public_snapshot(snapshot)
    require(manifest['synthetic'] or not any(urlsplit(source['url']).hostname in {'example.org','example.com','example.net'} for source in sources), 'RESERVED_FIXTURE_SOURCE')
    require(snapshot['issueDataVersion'] == manifest['datasetVersion'] and snapshot['generatedAt'] == manifest['generatedAt'], 'DATASET_VERSION_MISMATCH')
    require(len(snapshot['issues']) == manifest['rowCount'], 'ROW_COUNT_MISMATCH')
    require(sources == manifest['sourceReferences'], 'SOURCE_MANIFEST_MISMATCH')
    for issue in snapshot['issues']:
        require(period['startDate'] <= issue['eventStartDate'] <= issue['eventEndDate'] <= period['endDate'], 'EVENT_OUTSIDE_COVERAGE')
    return manifest


def _commit(parent, name, contents, *, allow_fixtures):
    """Validate a private directory before one atomic rename; no partial release visible."""
    parent = Path(parent); parent.mkdir(parents=True,exist_ok=True)
    target = parent/name
    lock = parent/(name+'.lock')
    try:
        descriptor = os.open(lock, os.O_CREAT|os.O_EXCL|os.O_WRONLY)
    except FileExistsError:
        raise DeliveryError('DELIVERY_LOCKED') from None
    os.close(descriptor)
    stage = parent/('.staging-'+uuid.uuid4().hex)
    try:
        if target.exists():
            validate(target,allow_fixtures=allow_fixtures)
            require(all((target/key).read_bytes() == value for key,value in contents.items()), 'IMMUTABLE_VERSION_CONFLICT')
            return target, False
        stage.mkdir()
        for key,value in contents.items():
            with (stage/key).open('xb') as stream:
                stream.write(value); stream.flush(); os.fsync(stream.fileno())
        validate(stage,allow_fixtures=allow_fixtures)
        os.rename(stage,target)
        return target, True
    finally:
        if stage.exists():
            for key in NAMES: (stage/key).unlink(missing_ok=True)
            stage.rmdir()
        lock.unlink()


def export_issues(draft_path, destination, *, start, end, discovery, synthetic=False):
    raw = Path(draft_path).read_bytes()
    draft = read_json(raw)
    requested_range = draft.get('requestedRange')
    if requested_range is not None:
        require(requested_range == {'start': start, 'end': end}, 'COVERAGE_RANGE_MISMATCH')
    require(bool(draft.get('synthetic', False)) == synthetic, 'FIXTURE_CLASSIFICATION_MISMATCH')
    finalized_draft, published_snapshot, report = finalize_for_publication(draft)
    require(report['rejectedCount'] == 0, 'DRAFT_CONTAINS_REJECTED_ISSUES')
    snapshot = handoff_snapshot(finalized_draft, published_snapshot)
    sources = public_snapshot(snapshot)
    version = snapshot['issueDataVersion']
    require(re.fullmatch('[A-Za-z0-9][A-Za-z0-9._-]{0,159}',version), 'INVALID_DATASET_VERSION')
    payload = encoded(snapshot)
    manifest = {'schemaVersion':'classet-handoff.v2','datasetKind':'ECONOMIC_ISSUES','datasetVersion':version,
        'validationStatus':'STRUCTURE_AND_EVIDENCE_VALIDATED','synthetic':synthetic,'generatedAt':snapshot['generatedAt'],
        'coverage':{'startDate':start,'endDate':end,'complete':False,'discoveryMethod':discovery},
        'files':[{'name':'issues.json','sha256':digest(payload),'bytes':len(payload)}], 'rowCount':len(snapshot['issues']),
        'producer':{'name':'classet-data-pipeline','policyVersion':'evidence-checked-handoff.v2','inputSha256':digest(raw)},
        'sourceReferences':sources}
    manifest_bytes = encoded(manifest)
    contents = {'manifest.json':manifest_bytes,'manifest.sha256':(digest(manifest_bytes)+'\n').encode('ascii'),'issues.json':payload}
    path, created = _commit(destination,version,contents,allow_fixtures=synthetic)
    deduplication = report['semanticDeduplication']
    return {
        'status':'EXPORTED' if created else 'ALREADY_EXPORTED', 'path':str(path), 'rowCount':manifest['rowCount'],
        'serviceActivated':False,
        # Kept outside the immutable three-file handoff contract, but returned
        # to the caller so an export has observable consolidation behaviour.
        'semanticDeduplication': {
            'mergedFamilyCount': deduplication['mergedFamilyCount'],
            'nearMissCount': len(deduplication['nearMisses']),
            'structuralNearMissCount': len(deduplication['structuralNearMisses']),
        },
    }


def receive(directory, root, *, allow_fixtures=False):
    manifest = validate(directory,allow_fixtures=allow_fixtures)
    contents = {name:(Path(directory)/name).read_bytes() for name in NAMES}
    # This is a local filesystem receiver contract test, never a PostgreSQL importer.
    path, created = _commit(Path(root)/manifest['datasetKind'],manifest['datasetVersion'],contents,allow_fixtures=allow_fixtures)
    return {'status':'RECEIVED' if created else 'ALREADY_RECEIVED','path':str(path),'serviceActivated':False,'databaseWritten':False}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest='command',required=True)
    export = commands.add_parser('export-issues')
    export.add_argument('--draft',type=Path,required=True);export.add_argument('--destination',type=Path,required=True)
    export.add_argument('--start',required=True);export.add_argument('--end',required=True)
    export.add_argument('--discovery',choices=['GDELT','CURATED_WEB_SEARCH','SYNTHETIC_FIXTURE'],required=True)
    export.add_argument('--synthetic',action='store_true')
    for name in ('validate','receive-demo'):
        command=commands.add_parser(name);command.add_argument('--bundle',type=Path,required=True)
        command.add_argument('--allow-fixtures',action='store_true')
        if name=='receive-demo':command.add_argument('--destination',type=Path,required=True)
    args=parser.parse_args()
    try:
        if args.command=='export-issues':
            result=export_issues(args.draft,args.destination,start=args.start,end=args.end,discovery=args.discovery,synthetic=args.synthetic)
        elif args.command=='validate':
            manifest=validate(args.bundle,allow_fixtures=args.allow_fixtures)
            result={'status':'VALID','datasetVersion':manifest['datasetVersion'],'rowCount':manifest['rowCount'],'serviceActivated':False}
        else:result=receive(args.bundle,args.destination,allow_fixtures=args.allow_fixtures)
    except (DeliveryError,ValueError,OSError,KeyError,TypeError) as exc:
        print(json.dumps({'status':'REJECTED','code':str(exc) if isinstance(exc,DeliveryError) else type(exc).__name__}))
        return 2
    print(json.dumps(result,ensure_ascii=True));return 0


if __name__=='__main__': raise SystemExit(main())
