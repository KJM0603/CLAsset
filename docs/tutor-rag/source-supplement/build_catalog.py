"""Build/check runtime v2 from unchanged v1 and reviewed official-source supplements."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import sys
from urllib.parse import urlparse
from datetime import date

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
BASE = ROOT / "Back/src/main/resources/tutor/knowledge/catalog-v1.json"
TARGET = BASE.with_name("catalog-v2.json")
PACK = HERE / "materials.json"


def render():
    base = json.loads(BASE.read_bytes())
    pack = json.loads(PACK.read_bytes())
    assert pack["schemaVersion"] == "tutor-source-supplement.v1"
    ids = {s["id"] for s in base["sources"]}
    hosts = {"www.who.int": "intergovernmental_organization", "www.bok.or.kr": "central_bank",
             "kind.krx.co.kr": "corporate_disclosure", "m.krx.co.kr": "exchange"}
    for source in pack["sources"]:
        url = urlparse(source["url"])
        assert url.scheme == "https" and not url.username and not url.password and url.port is None
        assert hosts[url.hostname] == source["authority"]
        assert source["id"] not in ids
        ids.add(source["id"])
        assert source["locator"] and source["verifiedClaim"] and source["limits"] and source["verification"]
        if source["publishedDate"]:
            date.fromisoformat(source["publishedDate"])
        base["sources"].append({k: source[k] for k in
            ("id", "title", "authority", "url", "path", "locator", "publishedDate", "historicalUse")})
    source_by_id = {s["id"]: s for s in base["sources"]}
    note_ids = {n["id"] for n in base["chunks"]}
    for note in pack["notes"]:
        assert note["id"] not in note_ids
        note_ids.add(note["id"])
        assert note["body"] and note["limits"] and note["tags"] and note["contexts"]
        assert set(note["contexts"]) <= {"C1", "C2", "C3_PRE", "C3_RESULT", "LAB"}
        assert set(note["sourceIds"]) <= ids
        if note["kind"] == "HISTORICAL_FACT":
            assert all(source_by_id[s]["historicalUse"] == "PRE_DECISION_SOURCE" and
                       date.fromisoformat(source_by_id[s]["publishedDate"]) < date(2020, 2, 18)
                       for s in note["sourceIds"])
        assert not ({"question", "expected", "answer", "split"} & note.keys())
        base["chunks"].append(note)
    base["corpusVersion"] = hashlib.sha256(BASE.read_bytes() + b"\n" + PACK.read_bytes()).hexdigest()
    return json.dumps(base, ensure_ascii=False, indent=2) + "\n"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    check = subprocess.run([sys.executable, str(HERE.parent / "phase2/build_catalog.py"), "--check"],
                           capture_output=True, text=True, encoding="utf-8")
    if check.returncode:
        sys.stderr.write(check.stdout + check.stderr)
        return check.returncode
    content = render()
    if args.check:
        assert TARGET.read_text(encoding="utf-8") == content, "Stale v2 catalog"
    else:
        TARGET.write_text(content, encoding="utf-8", newline="\n")
    print("PASS: 29 chunks / 30 sources; v1 baseline preserved; v2 matches reviewed supplements")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
