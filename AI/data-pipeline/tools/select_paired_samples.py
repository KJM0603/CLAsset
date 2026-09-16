"""1-1: draw the paired-validation samples from a server handoff directory (no GMS, no network).

Writes ``sample-manifest.json`` (+ ``sample-manifest.sha256``) and prints the
manifest hash. The runner refuses to start when the hash it is given differs,
so the sample cannot be changed after results are seen.
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "news-pipeline"))

from classet_data.paired_validation import load_population, select_samples  # noqa: E402
from classet_data.storage import write_json  # noqa: E402


def _utf8_stdout() -> None:
    """Windows consoles default to cp949; the tools print Korean and box characters."""
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    except (AttributeError, ValueError):
        pass


def main(argv: list[str] | None = None) -> int:
    _utf8_stdout()
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--server-root", type=Path, required=True, help="Directory holding candidates/ and news/ from the server")
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--seed", required=True, help="Fixed seed, e.g. S15P21A607-167-2026-09-16")
    parser.add_argument("--random-size", type=int, default=40)
    parser.add_argument("--reserve-to", type=int, default=120)
    parser.add_argument("--policy-size", type=int, default=10)
    parser.add_argument("--failure-size", type=int, default=10)
    args = parser.parse_args(argv)

    population = load_population(args.server_root)
    manifest = select_samples(population, seed=args.seed, random_size=args.random_size, reserve_to=args.reserve_to,
                              policy_size=args.policy_size, failure_size=args.failure_size)
    args.output.mkdir(parents=True, exist_ok=True)
    write_json(args.output / "sample-manifest.json", manifest)
    (args.output / "sample-manifest.sha256").write_text(manifest["manifestSha256"] + "\n", encoding="ascii")
    write_json(args.output / "population.json", population)
    summary = {"populationSize": population["counts"]["populationSize"], "candidateCount": population["counts"]["candidateCount"],
               "byOutcome": population["counts"]["byOutcome"], "sizes": manifest["sizes"], "overlap": len(manifest["overlap"]),
               "distribution": manifest["distribution"], "manifestSha256": manifest["manifestSha256"]}
    print(json.dumps(summary, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
