"""Offline integrity check for the phase 1 review pack; no retrieval/LLM evaluation."""

import hashlib
import json
import re
import sys
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlparse


PACK = Path(__file__).resolve().parent
ROOT = PACK.parents[2]
ALLOWED_HOSTS = {
    "www.bok.or.kr", "www.investor.gov", "www.who.int",
    "www.imf.org", "www.finra.org", "open.krx.co.kr",
}


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def main():
    errors = []
    checks = 0

    def check(condition, message):
        nonlocal checks
        checks += 1
        if not condition:
            errors.append(message)

    def read(name):
        return json.loads((PACK / name).read_text(encoding="utf-8"))

    source_doc = read("sources.json")
    question_doc = read("questions.json")
    note_doc = read("knowledge-notes.json")
    for doc, schema in [(source_doc, "sources"), (question_doc, "questions"),
                        (note_doc, "knowledge-notes")]:
        check(doc["schema_version"] == f"phase1.{schema}.v1", f"Schema: {schema}")
    external = source_doc["external_sources"]
    local = source_doc["project_sources"]
    denied = source_doc["not_admitted"]
    notes = {n["id"]: n for n in note_doc["notes"]}
    questions = question_doc["questions"]
    sources = {s["id"]: s for s in external + local}
    check(len(external) == 13 and len(local) == 12 and len(denied) == 3, "Source counts")
    check(len(sources) == len(external + local), "Duplicate source ID")
    check(len(notes) == len(note_doc["notes"]) == 26, "Note IDs/count")
    check(len({q["id"] for q in questions}) == len(questions) == 40, "Question IDs/count")
    check(not set(sources).intersection(s["id"] for s in denied), "Denied source admitted")
    for source in external:
        parsed = urlparse(source["url"])
        check(parsed.scheme == "https" and parsed.hostname in ALLOWED_HOSTS,
              f"Source host: {source['id']}")
        check(source["status"] == "BODY_CHECKED" and bool(source["locator"]),
              f"Missing body review: {source['id']}")
        if source["historical_use"] == "PRE_DECISION_SOURCE":
            check(bool(source["published_date"]) and source["published_date"] < "2020-02-18",
                  f"Historical cutoff: {source['id']}")
    for source in local:
        path = (ROOT / source["path"]).resolve()
        inside = ROOT in path.parents
        check(inside and path.is_file(), f"Local path: {source['id']}")
        if inside and path.is_file():
            check(digest(path) == source["sha256"], f"Source changed: {source['id']}")
    contexts = {"C1", "C2", "C3_PRE", "C3_RESULT", "LAB"}
    for note in notes.values():
        nid = note["id"]
        check(bool(note["body"]) and bool(note["limits"]), f"Incomplete note: {nid}")
        check(bool(note["source_ids"]) and set(note["source_ids"]) <= set(sources),
              f"Note source reference: {nid}")
        check(set(note["allowed_contexts"]) <= contexts, f"Context enum: {nid}")
        check(note["review_status"] == "AGENT_SOURCE_CHECKED", f"Review status: {nid}")
        if note["kind"] == "REVIEW_LIMIT":
            check(not note["allowed_contexts"], f"Review limit is searchable: {nid}")
        if note["kind"].startswith("HISTORICAL"):
            refs = [sources[s] for s in note["source_ids"] if s in sources and "url" in sources[s]]
            check(bool(refs) and all(s["historical_use"] == "PRE_DECISION_SOURCE" for s in refs),
                  f"Historical evidence scope: {nid}")
    gaps_text = (PACK / "OPEN_ITEMS.md").read_text(encoding="utf-8")
    for question in questions:
        qid = question["id"]
        refs = set(question["note_ids"])
        check(refs <= set(notes), f"Question note reference: {qid}")
        expected_sources = {s for nid in refs if nid in notes for s in notes[nid]["source_ids"]}
        check(set(question["source_ids"]) == expected_sources, f"Question source mapping: {qid}")
        check(bool(question["expected_checks"]), f"Question checks missing: {qid}")
        for gap in question["gap_ids"]:
            check(f"| {gap} |" in gaps_text, f"Unknown gap: {qid}/{gap}")
        if question["status"].startswith("READY"):
            check(bool(refs), f"Ready without notes: {qid}")
            target = {"C3_PRE", "C3_RESULT"} if question["context"] == "C3" else {question["context"]}
            check(all(target.intersection(notes[n]["allowed_contexts"]) for n in refs if n in notes),
                  f"Question/note scope mismatch: {qid}")
        else:
            check(bool(question["gap_ids"]), f"Unresolved question without gap: {qid}")
        if question["status"] == "READY_WITH_RUNTIME_CONTEXT":
            check(bool(question["runtime_requirements"]), f"Missing runtime requirements: {qid}")
    for context in ["C1", "C2", "C3", "LAB"]:
        group = [q for q in questions if q["context"] == context]
        check(len(group) == 10, f"Context count: {context}")
        check(Counter(q["split"] for q in group) == {"development": 6, "holdout": 4},
              f"Evaluation split: {context}")
    statuses = dict(Counter(q["status"] for q in questions))
    check(statuses == {"READY_MATERIAL": 26, "READY_WITH_RUNTIME_CONTEXT": 11,
                       "NEEDS_EVIDENCE": 2, "NEEDS_RUNTIME_AUDIT": 1}, "Coverage counts")
    for path in PACK.glob("*.md"):
        for target in re.findall(r"\]\(([^)]+)\)", path.read_text(encoding="utf-8")):
            if "://" not in target:
                check((path.parent / target).is_file() or target == "validation-report.json",
                      f"Broken document link: {path.name}/{target}")
    artifacts = {p.name: digest(p) for p in sorted(PACK.iterdir())
                 if p.is_file() and p.name != "validation-report.json"}
    report = {
        "checked_at_utc": datetime.now(timezone.utc).isoformat(),
        "result": "PASS" if not errors else "FAIL", "checks": checks, "errors": errors,
        "scope": "Offline pack integrity only; no live model, retrieval, or deployment verification",
        "baseline_commit": source_doc["baseline_commit"], "question_status_counts": statuses,
        "external_sources": len(external), "project_sources": len(local), "notes": len(notes),
        "artifact_sha256": artifacts,
    }
    print(json.dumps(report, ensure_ascii=False, indent=2))
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
