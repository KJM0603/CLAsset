"""Thread-safe GMS call/token/credit guard.

The GMS API reports token usage but never billed credits, so credit figures
are estimates from observed dashboard rates.  Every call reserves a worst-case
cost *before* the request and settles to the reported usage afterwards; a
failed or timed-out request keeps its worst case because it may still be
billed.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime, timezone
import math
import json
import os
from pathlib import Path
import threading
import uuid

from .storage import write_json

PROMPT_CREDIT_PER_TOKEN = 0.004
COMPLETION_CREDIT_PER_TOKEN = 0.01875
DEFAULT_COMPLETION_CAP = 1500


class GmsBudgetExceeded(ValueError):
    """Raised before a call when any configured limit would be exceeded."""

    def __init__(self, limit: str, snapshot: dict):
        super().__init__("GMS_BUDGET_EXCEEDED")
        self.limit = limit
        self.snapshot = snapshot


def estimate_credits(prompt_tokens: int, completion_tokens: int, *,
                     prompt_rate: float = PROMPT_CREDIT_PER_TOKEN, completion_rate: float = COMPLETION_CREDIT_PER_TOKEN) -> float:
    # Cached prompt tokens are billed at the full prompt rate, so no discount is applied.
    return round(prompt_tokens * prompt_rate + completion_tokens * completion_rate, 6)


@dataclass
class Reservation:
    purpose: str
    started_at: str
    prompt_tokens: int
    completion_tokens: int
    credits: float
    settled: bool = field(default=False)


class GmsBudget:
    def __init__(
        self, *, max_calls: int | None = None, max_prompt_tokens: int | None = None, max_completion_tokens: int | None = None,
        max_estimated_credits: float | None = None, prompt_credit_per_token: float = PROMPT_CREDIT_PER_TOKEN,
        completion_credit_per_token: float = COMPLETION_CREDIT_PER_TOKEN, chars_per_token_estimate: float = 2.0,
        default_completion_cap: int = DEFAULT_COMPLETION_CAP,
        checkpoint_path: Path | None = None,
    ) -> None:
        for name, value in (("max_calls", max_calls), ("max_prompt_tokens", max_prompt_tokens),
                            ("max_completion_tokens", max_completion_tokens), ("max_estimated_credits", max_estimated_credits)):
            if value is not None and (isinstance(value, bool) or not math.isfinite(value) or value < 0):
                raise ValueError(f"{name} must be finite and non-negative")
            if name != "max_estimated_credits" and value is not None and type(value) is not int:
                raise ValueError(f"{name} must be an integer")
        for value in (prompt_credit_per_token, completion_credit_per_token, chars_per_token_estimate):
            if isinstance(value, bool) or not math.isfinite(value) or value <= 0:
                raise ValueError("GMS rates and token estimate must be finite and positive")
        if type(default_completion_cap) is not int or default_completion_cap <= 0:
            raise ValueError("chars_per_token_estimate and default_completion_cap must be positive")
        self.max_calls, self.max_prompt_tokens = max_calls, max_prompt_tokens
        self.max_completion_tokens, self.max_estimated_credits = max_completion_tokens, max_estimated_credits
        self.prompt_credit_per_token, self.completion_credit_per_token = prompt_credit_per_token, completion_credit_per_token
        self.chars_per_token_estimate, self.default_completion_cap = chars_per_token_estimate, default_completion_cap
        self._lock = threading.Lock()
        self._in_flight: list[Reservation] = []
        self._ledger: list[dict] = []
        self._prompt_tokens = self._completion_tokens = self._cached_tokens = 0
        self._credits = 0.0
        self._stopped_by: str | None = None
        self.checkpoint_path = checkpoint_path
        self._checkpoint_failed = False
        with self._lock:
            self._checkpoint_locked()

    def _checkpoint_locked(self) -> None:
        if self.checkpoint_path is None:
            return
        path = self.checkpoint_path
        temporary = path.with_name(path.name + "." + uuid.uuid4().hex + ".tmp")
        try:
            path.parent.mkdir(parents=True, exist_ok=True)
            with temporary.open("x", encoding="utf-8") as stream:
                json.dump(self._snapshot_locked(), stream, ensure_ascii=False, allow_nan=False)
                stream.flush()
                os.fsync(stream.fileno())
            os.replace(temporary, path)
        except OSError:
            self._checkpoint_failed = True
            raise
        finally:
            temporary.unlink(missing_ok=True)

    def _credits_for(self, prompt_tokens: int, completion_tokens: int) -> float:
        return estimate_credits(prompt_tokens, completion_tokens, prompt_rate=self.prompt_credit_per_token,
                                completion_rate=self.completion_credit_per_token)

    def reserve(self, *, purpose: str, prompt_chars: int, completion_cap: int | None = None) -> Reservation:
        prompt_tokens = math.ceil(max(prompt_chars, 0) / self.chars_per_token_estimate)
        completion_tokens = int(completion_cap) if completion_cap else self.default_completion_cap
        reservation = Reservation(purpose=purpose, started_at=_utc_now(), prompt_tokens=prompt_tokens,
                                  completion_tokens=completion_tokens, credits=self._credits_for(prompt_tokens, completion_tokens))
        with self._lock:
            if self._checkpoint_failed:
                raise GmsBudgetExceeded("checkpoint_failed", self._snapshot_locked())
            pending_prompt = sum(item.prompt_tokens for item in self._in_flight)
            pending_completion = sum(item.completion_tokens for item in self._in_flight)
            pending_credits = sum(item.credits for item in self._in_flight)
            checks = (
                ("max_calls", self.max_calls, len(self._ledger) + len(self._in_flight) + 1),
                ("max_prompt_tokens", self.max_prompt_tokens, self._prompt_tokens + pending_prompt + prompt_tokens),
                ("max_completion_tokens", self.max_completion_tokens, self._completion_tokens + pending_completion + completion_tokens),
                ("max_estimated_credits", self.max_estimated_credits, self._credits + pending_credits + reservation.credits),
            )
            for name, limit, projected in checks:
                if limit is not None and projected > limit + 1e-9:
                    self._stopped_by = self._stopped_by or name
                    self._checkpoint_locked()
                    raise GmsBudgetExceeded(name, self._snapshot_locked())
            self._in_flight.append(reservation)
            self._checkpoint_locked()
        return reservation

    def _finish(self, reservation: Reservation, entry: dict) -> dict:
        with self._lock:
            if reservation.settled:
                raise ValueError("GMS_RESERVATION_ALREADY_SETTLED")
            reservation.settled = True
            self._in_flight.remove(reservation)
            self._prompt_tokens += entry["promptTokens"]
            self._completion_tokens += entry["completionTokens"]
            self._cached_tokens += entry["cachedTokens"]
            self._credits = round(self._credits + entry["estimatedCredits"], 6)
            self._ledger.append(entry)
            self._checkpoint_locked()
        return dict(entry)

    def settle(self, reservation: Reservation, usage: dict | None, *, code: str | None = None) -> dict:
        prompt = usage.get("prompt_tokens") if isinstance(usage, dict) else None
        completion = usage.get("completion_tokens") if isinstance(usage, dict) else None
        known = (type(prompt) is int and type(completion) is int and prompt >= 0 and completion >= 0)
        details = usage.get("prompt_tokens_details") if isinstance(usage, dict) else None
        cached = details.get("cached_tokens") if isinstance(details, dict) else 0
        cached = cached if isinstance(cached, int) and not isinstance(cached, bool) else 0
        completion_details = usage.get("completion_tokens_details") if isinstance(usage, dict) else None
        reasoning = completion_details.get("reasoning_tokens") if isinstance(completion_details, dict) else 0
        reasoning = reasoning if isinstance(reasoning, int) and not isinstance(reasoning, bool) else 0
        if not known:
            prompt, completion = reservation.prompt_tokens, reservation.completion_tokens
        entry = {"purpose": reservation.purpose, "startedAt": reservation.started_at, "promptTokens": prompt,
                 "completionTokens": completion, "cachedTokens": cached, "reasoningTokens": reasoning,
                 "estimatedCredits": self._credits_for(prompt, completion), "usageUnknown": not known, "code": code}
        return self._finish(reservation, entry)

    def settle_failed(self, reservation: Reservation, code: str, usage: dict | None = None) -> dict:
        if usage is not None:
            return self.settle(reservation, usage, code=code)
        entry = {"purpose": reservation.purpose, "startedAt": reservation.started_at, "promptTokens": reservation.prompt_tokens,
                 "completionTokens": reservation.completion_tokens, "cachedTokens": 0, "reasoningTokens": 0,
                 "estimatedCredits": reservation.credits, "usageUnknown": True, "code": code}
        return self._finish(reservation, entry)

    def _snapshot_locked(self) -> dict:
        pending_credits = round(sum(item.credits for item in self._in_flight), 6)
        return {
            "limits": {"maxCalls": self.max_calls, "maxPromptTokens": self.max_prompt_tokens,
                       "maxCompletionTokens": self.max_completion_tokens, "maxEstimatedCredits": self.max_estimated_credits},
            "rates": {"promptCreditPerToken": self.prompt_credit_per_token, "completionCreditPerToken": self.completion_credit_per_token,
                      "charsPerTokenEstimate": self.chars_per_token_estimate, "defaultCompletionCap": self.default_completion_cap},
            "calls": len(self._ledger), "inFlight": len(self._in_flight),
            "totals": {"promptTokens": self._prompt_tokens, "completionTokens": self._completion_tokens, "cachedTokens": self._cached_tokens,
                       "estimatedCredits": self._credits, "worstCaseCreditsIncludingInFlight": round(self._credits + pending_credits, 6)},
            "stoppedBy": self._stopped_by, "ledger": [dict(item) for item in self._ledger],
        }

    def snapshot(self) -> dict:
        with self._lock:
            return self._snapshot_locked()

    def write_ledger(self, path: Path) -> None:
        write_json(path, self.snapshot())


def _utc_now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
