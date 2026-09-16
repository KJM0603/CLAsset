"""One shared directory, one active process, durable pre-call reservations.

This is an estimated-credit guard for participating jobs, not provider billing.
Never delete a stale lock automatically: a crashed job may have billed requests.
"""
from contextlib import contextmanager
import json
import math
import os
from pathlib import Path
import uuid

from .gms_budget import GmsBudget


@contextmanager
def campaign_budget(directory: Path, *, campaign_max_credits: float, **limits):
    if isinstance(campaign_max_credits, bool) or not math.isfinite(campaign_max_credits) or campaign_max_credits <= 0:
        raise ValueError("GMS_CAMPAIGN_LIMIT_INVALID")
    directory.mkdir(parents=True, exist_ok=True)
    lock = directory / "active.lock"
    try:
        descriptor = os.open(lock, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    except FileExistsError as exc:
        raise ValueError("GMS_CAMPAIGN_LOCKED_REQUIRES_AUDIT") from exc
    os.close(descriptor)
    budget = None
    try:
        used = 0.0
        for path in sorted((directory / "runs").glob("*.json")):
            try:
                data = json.loads(path.read_text(encoding="utf-8"))
                amount = data["totals"]["worstCaseCreditsIncludingInFlight"]
                settled = data["totals"]["estimatedCredits"]
                if isinstance(amount, bool) or not isinstance(amount, (int, float)) or not math.isfinite(amount) or amount < 0:
                    raise ValueError("invalid total")
                if isinstance(settled, bool) or not isinstance(settled, (int, float)) or not math.isfinite(settled) or not 0 <= settled <= amount:
                    raise ValueError("invalid settled total")
                if (type(data["calls"]) is not int or type(data["inFlight"]) is not int
                        or data["calls"] < 0 or data["inFlight"] < 0
                        or len(data["ledger"]) != data["calls"]):
                    raise ValueError("invalid counts")
                used += amount
                if not math.isfinite(used):
                    raise ValueError("invalid sum")
            except (OSError, KeyError, TypeError, ValueError) as exc:
                raise ValueError("GMS_CAMPAIGN_LEDGER_INVALID") from exc
        if used >= campaign_max_credits:
            raise ValueError("GMS_CAMPAIGN_EXHAUSTED")
        run_limit = limits.get("max_estimated_credits")
        limits["max_estimated_credits"] = min(campaign_max_credits if run_limit is None else run_limit,
                                                campaign_max_credits - used)
        budget = GmsBudget(**limits, checkpoint_path=directory / "runs" / (uuid.uuid4().hex + ".json"))
        yield budget
    finally:
        # An interrupted request or checkpoint failure requires manual audit.
        if budget is None or (not budget._checkpoint_failed and budget.snapshot()["inFlight"] == 0):
            lock.unlink(missing_ok=True)
