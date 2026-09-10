"""Run arbitrary real article clusters through the relevance extractor."""

from __future__ import annotations

import argparse
from hashlib import sha256
import json
from pathlib import Path

from .gms_client import GMSClient
from .market_policy import derive_market_fields
from .relevance_policy import finalize_relevance_output
from .settings import GMSSettings


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--prompt", type=Path, required=True)
    parser.add_argument("--schema", type=Path, required=True)
    parser.add_argument("--input", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()

    prompt = args.prompt.read_text(encoding="utf-8")
    schema = json.loads(args.schema.read_text(encoding="utf-8"))
    clusters = json.loads(args.input.read_text(encoding="utf-8"))["clusters"]
    settings = GMSSettings()
    client = GMSClient(settings)
    rows = []
    for cluster in clusters:
        raw = client.complete_json(
            developer_prompt=prompt,
            user_payload=cluster,
            output_schema=schema,
        )
        final = finalize_relevance_output(raw, cluster.get("periodContext"))
        final.update(derive_market_fields(final))
        rows.append({"clusterId": cluster["clusterId"], "output": final, "rawOutput": raw})
    payload = {
        "provider": "SSAFY_GMS",
        "model": settings.model,
        "promptSha256": sha256(prompt.encode()).hexdigest(),
        "input": str(args.input),
        "clusterCount": len(clusters),
        "results": rows,
    }
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps({"model": settings.model, "clusters": len(rows), "output": str(args.output)}, ensure_ascii=False))


if __name__ == "__main__":
    main()
