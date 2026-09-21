"""Minimal OpenAI-compatible GMS Chat Completions client."""

from __future__ import annotations

import json
from typing import Any

import httpx

from .settings import GMSSettings


class GMSResponseError(RuntimeError):
    """Raised when GMS returns a response that cannot satisfy the contract.

    ``finish_reason``, ``refusal`` and ``content_preview`` (first 300 chars of
    the generated text, never headers or keys) let callers record *why* a
    successful HTTP response was unusable instead of a bare class name.
    """

    def __init__(self, message: str, *, finish_reason: str | None = None, refusal: str | None = None,
                 content_preview: str | None = None, http_status: int | None = None,
                 transport_error: str | None = None) -> None:
        super().__init__(message)
        self.finish_reason = finish_reason
        self.refusal = refusal
        self.content_preview = content_preview
        self.http_status = http_status
        # "TIMEOUT" / "ERROR": no HTTP response was read, so the request may or may not have been
        # processed (and billed) by the provider. Callers must not treat this like an empty model reply.
        self.transport_error = transport_error

    @property
    def code(self) -> str:
        if self.transport_error is not None:
            return f"GMS_TRANSPORT_{self.transport_error}"
        if self.http_status is not None:
            return f"GMS_HTTP_{self.http_status}"
        if self.refusal:
            return "GMS_REFUSAL"
        if self.finish_reason == "length":
            return "GMS_OUTPUT_TRUNCATED"
        if self.finish_reason == "content_filter":
            return "GMS_CONTENT_FILTER"
        return "GMS_INVALID_JSON"


class GMSClient:
    def __init__(self, settings: GMSSettings, *, timeout_seconds: float = 90.0, reasoning_effort: str | None = None) -> None:
        if reasoning_effort is not None and reasoning_effort not in {"minimal", "low", "medium", "high"}:
            raise ValueError("GMS_REASONING_EFFORT_INVALID")
        self.settings = settings
        self.reasoning_effort = reasoning_effort
        self.timeout_seconds = timeout_seconds
        self.last_usage: dict[str, Any] | None = None
        # Provider response id, kept even when the body fails to parse: an unusable reply can still be billed.
        self.last_response_id: str | None = None

    def complete_json(
        self,
        *,
        developer_prompt: str,
        user_payload: dict[str, Any],
        output_schema: dict[str, Any],
    ) -> dict[str, Any]:
        result, _usage = self.complete_json_with_usage(
            developer_prompt=developer_prompt, user_payload=user_payload, output_schema=output_schema
        )
        return result

    def complete_json_with_usage(
        self,
        *,
        developer_prompt: str,
        user_payload: dict[str, Any],
        output_schema: dict[str, Any],
        max_completion_tokens: int | None = None,
    ) -> tuple[dict[str, Any], dict[str, Any] | None]:
        """Return ``(result, usage)``; ``usage`` is the provider's token accounting or None."""
        request_body: dict[str, Any] = {
            "model": self.settings.model,
            "messages": [
                {"role": "developer", "content": developer_prompt},
                {"role": "user", "content": json.dumps(user_payload, ensure_ascii=False)},
            ],
            "response_format": {
                "type": "json_schema",
                "json_schema": {
                    "name": "classet_relevance_v2",
                    "strict": True,
                    "schema": output_schema,
                },
            },
        }
        if max_completion_tokens is not None:
            request_body["max_completion_tokens"] = int(max_completion_tokens)
        if self.reasoning_effort is not None:
            request_body["reasoning_effort"] = self.reasoning_effort
        self.last_usage = None
        self.last_response_id = None
        try:
            response = httpx.post(
                self.settings.chat_completions_url,
                headers={
                    "Content-Type": "application/json",
                    "Authorization": f"Bearer {self.settings.api_key}",
                },
                json=request_body,
                timeout=self.timeout_seconds,
            )
            response.raise_for_status()
        except httpx.HTTPStatusError as exc:
            body = exc.response.text[:1000]
            raise GMSResponseError(f"GMS HTTP {exc.response.status_code}: {body}", http_status=exc.response.status_code) from exc
        except httpx.TimeoutException as exc:
            raise GMSResponseError(f"GMS request timed out: {type(exc).__name__}", transport_error="TIMEOUT") from exc
        except httpx.HTTPError as exc:
            raise GMSResponseError(f"GMS request failed: {type(exc).__name__}", transport_error="ERROR") from exc

        finish_reason = refusal = content = None
        try:
            payload = response.json()
            # A length-limited or invalid JSON completion can still be billed.
            # Preserve provider usage before parsing the generated content.
            usage = payload.get("usage") if isinstance(payload, dict) else None
            self.last_usage = usage if isinstance(usage, dict) else None
            response_id = payload.get("id") if isinstance(payload, dict) else None
            self.last_response_id = response_id if isinstance(response_id, str) else None
            choice = payload["choices"][0]
            finish_reason = choice.get("finish_reason") if isinstance(choice, dict) else None
            message = choice["message"]
            refusal = message.get("refusal") if isinstance(message, dict) else None
            content = message["content"]
            result = json.loads(content)
        except (ValueError, KeyError, IndexError, TypeError) as exc:
            raise GMSResponseError(
                "GMS response does not contain a valid JSON message", finish_reason=finish_reason,
                refusal=refusal if isinstance(refusal, str) else None,
                content_preview=content[:300] if isinstance(content, str) else None,
            ) from exc
        if not isinstance(result, dict):
            raise GMSResponseError("GMS message content must be a JSON object", finish_reason=finish_reason,
                                   content_preview=content[:300] if isinstance(content, str) else None)
        return result, self.last_usage
