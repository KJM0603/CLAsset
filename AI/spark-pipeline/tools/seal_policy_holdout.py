"""Seal or verify a private policy holdout JSONL file."""
from __future__ import annotations

import argparse
import json
from pathlib import Path
import sys

from classet_spark.policy_holdout import HoldoutError, commitment_for, verify_commitment

MINIMUM_HOLDOUT_CASES = 20


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description=__doc__)
    subparsers = parser.add_subparsers(dest="command", required=True)
    seal = subparsers.add_parser("seal", help="Validate a private JSONL and write only its commitment")
    seal.add_argument("--input", type=Path, required=True)
    seal.add_argument("--output", type=Path, required=True)
    verify = subparsers.add_parser("verify", help="Verify that private JSONL still matches a commitment")
    verify.add_argument("--input", type=Path, required=True)
    verify.add_argument("--commitment", type=Path, required=True)
    return parser


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    try:
        if args.command == "seal":
            commitment = commitment_for(args.input, minimum_cases=MINIMUM_HOLDOUT_CASES)
            if args.output.exists():
                raise HoldoutError(f"COMMITMENT_ALREADY_EXISTS:{args.output}")
            args.output.parent.mkdir(parents=True, exist_ok=True)
            args.output.write_text(
                json.dumps(commitment, ensure_ascii=False, sort_keys=True, indent=2) + "\n",
                encoding="utf-8",
            )
        else:
            commitment = json.loads(args.commitment.read_text(encoding="utf-8"))
            verify_commitment(args.input, commitment, minimum_cases=MINIMUM_HOLDOUT_CASES)
            commitment = {"verified": True, **commitment}
    except (HoldoutError, OSError, json.JSONDecodeError) as exc:
        print(str(exc), file=sys.stderr)
        return 2
    print(json.dumps(commitment, ensure_ascii=False, sort_keys=True))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
