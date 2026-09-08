"""Reapply deterministic relevance policy to preserved GMS raw outputs."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

from .market_policy import derive_market_fields
from .relevance_policy import finalize_relevance_output


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--source", type=Path, required=True)
    parser.add_argument("--input", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()

    payload = json.loads(args.source.read_text(encoding="utf-8"))
    clusters = json.loads(args.input.read_text(encoding="utf-8"))["clusters"]
    contexts = {cluster["clusterId"]: cluster.get("periodContext") for cluster in clusters}

    for row in payload["results"]:
        final = finalize_relevance_output(row["rawOutput"], contexts.get(row["clusterId"]))
        final.update(derive_market_fields(final))
        row["output"] = final

    payload["reprocessedFrom"] = str(args.source)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps({"clusters": len(payload["results"]), "output": str(args.output)}, ensure_ascii=False))


if __name__ == "__main__":
    main()
