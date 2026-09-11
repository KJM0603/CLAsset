"""Replay preserved real article bodies through the current contract in isolated output."""
import argparse
from concurrent.futures import ThreadPoolExecutor, as_completed
import json
from pathlib import Path
from urllib.parse import urlsplit
from . import news
from .storage import write_json, digest
from classet_news.publisher import finalize_for_publication

ROOT = Path(__file__).resolve().parents[1] / 'output' / 'backtest-validation'

def replay(folder, workers=3):
    sources = {}
    provenance = {}
    for file in sorted((ROOT / folder / 'predictions').glob('*.json')):
        record = json.loads(file.read_text(encoding='utf-8'))
        for source in record['input']['sources']:
            sources[source['url']] = source
            provenance[source['sourceId']] = {'inputFile': str(file), 'sha256': digest(file.read_bytes()), 'bodySource': 'PRESERVED_REAL_EXTRACTION_INPUT'}
    destination = ROOT / (folder + '-v28')
    write_json(destination / 'revalidation-state.json', {'status':'RUNNING','startedAt':news.utc_now(),'extractorVersion':news.VERSION})
    def work(source):
        candidate = {'url': source['url'], 'title': source['title'], 'domain': urlsplit(source['url']).hostname}
        result = news.collect(destination / source['sourceId'], 'v28-' + source['sourceId'], limit=1,
                              candidates=[candidate], prepared_sources={source['url']:source})
        write_json(destination / source['sourceId'] / 'result.json', result)
        return source['sourceId'], result
    results = []
    with ThreadPoolExecutor(max_workers=workers) as pool:
        pending = [pool.submit(work, source) for source in sources.values()]
        for future in as_completed(pending):
            source_id, result = future.result()
            results.append({'sourceId':source_id, 'extractorVersion':result.get('extractorVersion'), 'promptSha256':result.get('promptSha256'), 'reviewPromptSha256':result.get('reviewPromptSha256'), 'publishedCount':result['publishedCount'], 'failures':result['failures']})
            print(json.dumps(results[-1],ensure_ascii=True), flush=True)
    drafts = []
    accepted = {r['sourceId'] for r in results if r['publishedCount'] > 0}
    for source in sources.values():
        if source['sourceId'] not in accepted:
            continue
        file = destination / source['sourceId'] / 'drafts.json'
        if file.exists():
            drafts.extend(json.loads(file.read_text(encoding='utf-8'))['issues'])
    generated_at = news.utc_now()
    version = folder + '-' + news.VERSION + '-' + generated_at.replace(':','').replace('-','') + '-' + digest(json.dumps(drafts, ensure_ascii=False, sort_keys=True).encode())[:10]
    finalized_draft, snapshot, report = finalize_for_publication({'issueDataVersion':version, 'generatedAt':generated_at, 'issues':drafts})
    write_json(destination / 'snapshots' / (version + '.json'), snapshot)
    write_json(destination / 'issue-snapshot.json', snapshot)
    write_json(destination / 'validation-report.json', report)
    write_json(destination / 'semantic-dedup-report.json', report['semanticDeduplication'])
    write_json(destination / 'result.json', {'extractorVersion':news.VERSION, 'issueDataVersion':snapshot['issueDataVersion'], 'snapshotSha256':digest((destination / 'issue-snapshot.json').read_bytes()), 'coverage':'PRESERVED_WEB_SEARCH_SAMPLE', 'completeHistoricalCoverage':False, 'sources':provenance,'results':results, 'publishedCount':len(snapshot['issues'])})
    write_json(destination / 'revalidation-state.json', {'status':'COMPLETE','finishedAt':news.utc_now(),'extractorVersion':news.VERSION,'issueDataVersion':snapshot['issueDataVersion']})
    return snapshot

if __name__ == '__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--folder',choices=['news-september','news-historical'],required=True)
    args=parser.parse_args()
    print(json.dumps({'publishedCount':len(replay(args.folder)['issues'])}))
