"""Bounded HTTP fetching with redirect and public-address checks for article URLs."""
from __future__ import annotations

import ipaddress
import socket
import time
from urllib.parse import urljoin, urlsplit

import httpx


class FetchError(RuntimeError):
    pass


def public_url(url: str) -> None:
    parts = urlsplit(url)
    if parts.scheme not in {"https", "http"} or not parts.hostname or parts.username or parts.password:
        raise FetchError("INVALID_SOURCE_URL")
    if parts.port not in {None, 80, 443}:
        raise FetchError("INVALID_SOURCE_PORT")
    try:
        addresses = socket.getaddrinfo(parts.hostname, parts.port or (443 if parts.scheme == "https" else 80), type=socket.SOCK_STREAM)
    except OSError as exc:
        raise FetchError("SOURCE_DNS_FAILED") from exc
    if not addresses or any(not ipaddress.ip_address(item[4][0]).is_global for item in addresses):
        raise FetchError("NON_PUBLIC_SOURCE_URL")


def fetch(url: str, *, max_bytes: int = 5_000_000, attempts: int = 3) -> bytes:
    for attempt in range(attempts):
        try:
            current = url
            with httpx.Client(timeout=httpx.Timeout(30, connect=10), follow_redirects=False,
                              headers={"User-Agent": "ClassetDataPipeline/0.1"}) as client:
                for _ in range(6):
                    public_url(current)
                    with client.stream("GET", current) as response:
                        if response.status_code in {301, 302, 303, 307, 308}:
                            current = urljoin(current, response.headers.get("location", ""))
                            continue
                        response.raise_for_status()
                        data = bytearray()
                        for chunk in response.iter_bytes():
                            data.extend(chunk)
                            if len(data) > max_bytes:
                                raise FetchError("SOURCE_TOO_LARGE")
                        return bytes(data)
                raise FetchError("SOURCE_REDIRECT_LIMIT")
        except httpx.HTTPStatusError as exc:
            if exc.response.status_code not in {429, 500, 502, 503, 504} or attempt == attempts - 1:
                raise FetchError(f"SOURCE_HTTP_{exc.response.status_code}") from None
        except httpx.HTTPError:
            if attempt == attempts - 1:
                raise FetchError("SOURCE_CONNECTION_FAILED") from None
        time.sleep(2 ** attempt)
    raise FetchError("SOURCE_FETCH_FAILED")
