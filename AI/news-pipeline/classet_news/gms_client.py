"""Minimal OpenAI-compatible GMS Chat Completions client."""

from __future__ import annotations

import json
from typing import Any

import httpx

from .settings import GMSSettings


class GMSResponseError(RuntimeError):
    """Raised when GMS returns a response that cannot satisfy the contract."""


class GMSClient:
    def __init__(self, settings: GMSSettings, *, timeout_seconds: float = 90.0) -> None:
        self.settings = settings
        self.timeout_seconds = timeout_seconds
        self.last_usage: dict[str, Any] | None = None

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
        self.last_usage = None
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
            raise GMSResponseError(f"GMS HTTP {exc.response.status_code}: {body}") from exc
        except httpx.HTTPError as exc:
            raise GMSResponseError(f"GMS request failed: {exc}") from exc

        try:
            payload = response.json()
            # A length-limited or invalid JSON completion can still be billed.
            # Preserve provider usage before parsing the generated content.
            usage = payload.get("usage") if isinstance(payload, dict) else None
            self.last_usage = usage if isinstance(usage, dict) else None
            content = payload["choices"][0]["message"]["content"]
            result = json.loads(content)
        except (ValueError, KeyError, IndexError, TypeError) as exc:
            raise GMSResponseError("GMS response does not contain a valid JSON message") from exc
        if not isinstance(result, dict):
            raise GMSResponseError("GMS message content must be a JSON object")
        return result, self.last_usage
