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
from classet_news.publisher import publish_snapshot
from .storage import digest

NAMES = {'manifest.json', 'manifest.sha256', 'issues.json'}
ASSETS = {'EQUITY', 'BOND', 'GOLD', 'CASH'}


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


def exact(value, keys):
    require(isinstance(value, dict) and set(value) == set(keys.split()), 'UNEXPECTED_OR_MISSING_FIELDS')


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
    exact(snapshot, 'issueDataVersion generatedAt issues')
    text(snapshot['issueDataVersion']); timestamp(snapshot['generatedAt'])
    require(isinstance(snapshot['issues'], list), 'ISSUES_ARRAY_REQUIRED')
    seen, sources = set(), {}
    for issue in snapshot['issues']:
        exact(issue, 'issueId title eventStartDate eventEndDate confirmedFacts sources macroVariables affectedIndustries relatedAssets possibleImpactPaths uncertainties verification')
        identity = issue['issueId']
        require(type(identity) is int and 0 < identity <= 2**63-1 and identity not in seen, 'INVALID_OR_DUPLICATE_ISSUE_ID')
        seen.add(identity); text(issue['title'])
        require(re.search('[가-힣]', issue['title']), 'KOREAN_TITLE_REQUIRED')
        start, end = date.fromisoformat(issue['eventStartDate']), date.fromisoformat(issue['eventEndDate'])
        require(start <= end <= datetime.now(timezone.utc).date(), 'INVALID_EVENT_PERIOD')
        require(issue['verification'] == {'method':'AUTOMATED_EVIDENCE_CHECK', 'status':'PUBLISHED'}, 'UNPUBLISHED_ISSUE')
        require(isinstance(issue['sources'], list) and bool(issue['sources']), 'SOURCES_REQUIRED')
        local_sources = set()
        for source in issue['sources']:
            exact(source, 'sourceId publisher title url publishedAt sourceType')
            for key in ('sourceId','publisher','title'): text(source[key])
            require(source['sourceType'] in {'PRESS','OFFICIAL','RESEARCH'}, 'SOURCE_TYPE_INVALID')
            safe_url(source['url']); timestamp(source['publishedAt'])
            require(source['sourceId'] not in local_sources, 'DUPLICATE_SOURCE_ID')
            local_sources.add(source['sourceId'])
            require(source['sourceId'] not in sources or sources[source['sourceId']] == source, 'SOURCE_ID_CONFLICT')
            sources[source['sourceId']] = source
        require(isinstance(issue['confirmedFacts'], list) and bool(issue['confirmedFacts']), 'FACTS_REQUIRED')
        for fact in issue['confirmedFacts']:
            exact(fact, 'text sourceIds'); text(fact['text'])
            require(re.search('[가-힣]', fact['text']), 'KOREAN_FACT_REQUIRED')
            require(isinstance(fact['sourceIds'],list) and bool(fact['sourceIds']) and len(fact['sourceIds']) == len(set(fact['sourceIds'])) and set(fact['sourceIds']) <= local_sources, 'FACT_SOURCE_REFERENCE_INVALID')
        for key in ('macroVariables','affectedIndustries','relatedAssets','uncertainties'):
            require(isinstance(issue[key], list), 'ARRAY_REQUIRED')
            for value in issue[key]: text(value)
        require(bool(issue['relatedAssets']) and set(issue['relatedAssets']) <= ASSETS and len(issue['relatedAssets']) == len(set(issue['relatedAssets'])), 'ASSET_CLASS_INVALID')
        require(isinstance(issue['possibleImpactPaths'],list), 'IMPACT_PATH_ARRAY_REQUIRED')
        for impact in issue['possibleImpactPaths']:
            exact(impact, 'text relatedAssets'); text(impact['text'])
            require(isinstance(impact['relatedAssets'],list) and bool(impact['relatedAssets']) and set(impact['relatedAssets']) <= set(issue['relatedAssets']), 'IMPACT_ASSET_INVALID')
    return [{k:v for k,v in sources[key].items() if k != 'title'} for key in sorted(sources)]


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
    schema = json.loads(files('classet_data').joinpath('delivery-schema.json').read_text(encoding='utf-8'))
    require(not list(Draft202012Validator(schema,format_checker=FormatChecker()).iter_errors(manifest)), 'MANIFEST_SCHEMA_INVALID')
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
    require(bool(draft.get('synthetic', False)) == synthetic, 'FIXTURE_CLASSIFICATION_MISMATCH')
    snapshot, report = publish_snapshot(draft)
    require(report['rejectedCount'] == 0, 'DRAFT_CONTAINS_REJECTED_ISSUES')
    sources = public_snapshot(snapshot)
    version = snapshot['issueDataVersion']
    require(re.fullmatch('[A-Za-z0-9][A-Za-z0-9._-]{0,159}',version), 'INVALID_DATASET_VERSION')
    payload = encoded(snapshot)
    manifest = {'schemaVersion':'classet-handoff.v1','datasetKind':'ECONOMIC_ISSUES','datasetVersion':version,
        'validationStatus':'STRUCTURE_AND_EVIDENCE_VALIDATED','synthetic':synthetic,'generatedAt':snapshot['generatedAt'],
        'coverage':{'startDate':start,'endDate':end,'complete':False,'discoveryMethod':discovery},
        'files':[{'name':'issues.json','sha256':digest(payload),'bytes':len(payload)}], 'rowCount':len(snapshot['issues']),
        'producer':{'name':'classet-data-pipeline','policyVersion':'evidence-checked-handoff.v1','inputSha256':digest(raw)},
        'sourceReferences':sources}
    manifest_bytes = encoded(manifest)
    contents = {'manifest.json':manifest_bytes,'manifest.sha256':(digest(manifest_bytes)+'\n').encode('ascii'),'issues.json':payload}
    path, created = _commit(destination,version,contents,allow_fixtures=synthetic)
    return {'status':'EXPORTED' if created else 'ALREADY_EXPORTED','path':str(path),'rowCount':manifest['rowCount'],'serviceActivated':False}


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
