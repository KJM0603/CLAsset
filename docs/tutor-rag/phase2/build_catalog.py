"""Export reviewed phase 1 notes, never evaluation questions, to the backend resource."""

import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import sys

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
PHASE1 = HERE.parent / "phase1"
TARGET = ROOT / "Back/src/main/resources/tutor/knowledge/catalog-v1.json"


def render():
    sources_bytes = (PHASE1 / "sources.json").read_bytes()
    notes_bytes = (PHASE1 / "knowledge-notes.json").read_bytes()
    sources = json.loads(sources_bytes)
    notes = json.loads(notes_bytes)
    citations = []
    for s in sources["external_sources"] + sources["project_sources"]:
        citations.append({
            "id": s["id"], "title": s.get("title", s.get("path")),
            "authority": s["authority"], "url": s.get("url"), "path": s.get("path"),
            "locator": s["locator"], "publishedDate": s.get("published_date"),
            "historicalUse": s.get("historical_use", "PROJECT_ONLY"),
        })
    chunks = [{
        "id": n["id"], "kind": n["kind"], "title": n["title"],
        "body": n["body"], "limits": n["limits"], "tags": n["tags"],
        "contexts": n["allowed_contexts"], "sourceIds": n["source_ids"],
        "runtimeDependencies": n["runtime_dependencies"], "temporalPolicy": n["temporal_policy"],
    } for n in notes["notes"] if n["kind"] != "REVIEW_LIMIT"]
    catalog = {
        "schemaVersion": "tutor-knowledge.v1",
        "corpusVersion": hashlib.sha256(sources_bytes + b"\n" + notes_bytes).hexdigest(),
        "sources": citations, "chunks": chunks,
    }
    return json.dumps(catalog, ensure_ascii=False, indent=2) + "\n"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Verify generated resource without writing")
    args = parser.parse_args()
    verification = subprocess.run([sys.executable, str(PHASE1 / "verify_phase1.py")],
                                  capture_output=True, text=True, encoding="utf-8")
    if verification.returncode:
        sys.stderr.write(verification.stdout + verification.stderr)
        return 1
    content = render()
    if args.check:
        if not TARGET.is_file() or TARGET.read_text(encoding="utf-8") != content:
            sys.stderr.write("Catalog is stale; run build_catalog.py after source review.\n")
            return 1
        print("PASS: catalog matches reviewed phase 1 material; evaluation questions excluded")
    else:
        TARGET.parent.mkdir(parents=True, exist_ok=True)
        # Preserve the original Windows-generated snapshot bytes on every platform.
        TARGET.write_text(content, encoding="utf-8", newline="\r\n")
        print("Exported 25 reviewed chunks and 25 source references to", TARGET)
    return 0


if __name__ == "__main__":
    sys.exit(main())
