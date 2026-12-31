#!/usr/bin/env python3
"""Fail-closed, DNS-pinned HTTPS transport for local publisher research."""
from __future__ import annotations
import http.client
import ipaddress
import socket
import ssl
import queue
import threading
import time
from urllib.parse import urljoin, urlsplit
from urllib.robotparser import RobotFileParser

BOT_TOKEN = "PinkQueenPlusResearchBot"
REDIRECT_STATUSES = {301, 302, 303, 307, 308}

class TransportDenied(RuntimeError):
    def __init__(self, reason: str):
        super().__init__(reason)
        self.reason = reason

class _PinnedHTTPSConnection(http.client.HTTPSConnection):
    """Dial a validated IP while retaining hostname TLS certificate verification."""
    def __init__(self, host, address, port, timeout):
        super().__init__(host=host, port=port, timeout=timeout, context=ssl.create_default_context())
        self.validated_address = address
    def connect(self):
        raw = socket.create_connection((self.validated_address, self.port), self.timeout)
        try:
            self.sock = self._context.wrap_socket(raw, server_hostname=self.host)
        except Exception:
            raw.close()
            raise

_DNS_LOOKUP_SLOTS = threading.BoundedSemaphore(4)

def _bounded_getaddrinfo(host, port, timeout, resolver=None):
    """Bound DNS wait time and cap orphaned resolver threads if the OS resolver hangs."""
    if not isinstance(timeout, (int, float)) or timeout <= 0:
        raise ValueError("DNS timeout must be positive")
    lookup = resolver or socket.getaddrinfo
    deadline = time.monotonic() + timeout
    if not _DNS_LOOKUP_SLOTS.acquire(timeout=timeout):
        raise TransportDenied("dns_resolution_capacity_exhausted")
    result = queue.Queue(maxsize=1)

    def run_lookup():
        try:
            result.put(("ok", lookup(host, port, type=socket.SOCK_STREAM)))
        except Exception as exc:
            result.put(("error", exc))
        finally:
            _DNS_LOOKUP_SLOTS.release()

    worker = threading.Thread(target=run_lookup, name="pp-bounded-dns", daemon=True)
    try:
        worker.start()
    except Exception as exc:
        _DNS_LOOKUP_SLOTS.release()
        raise TransportDenied("dns_resolution_failed") from exc
    remaining = max(0.0, deadline - time.monotonic())
    try:
        status, value = result.get(timeout=remaining)
    except queue.Empty as exc:
        raise TransportDenied("dns_resolution_timeout") from exc
    if status == "error":
        raise TransportDenied("dns_resolution_failed") from value
    return value

def resolve_public_addresses(host, timeout=8):
    records = _bounded_getaddrinfo(host, 443, timeout)
    addresses = sorted({record[4][0] for record in records})
    if not addresses:
        raise TransportDenied("dns_resolution_empty")
    try:
        if any(not ipaddress.ip_address(address).is_global for address in addresses):
            raise TransportDenied("destination_not_public")
    except ValueError as exc:
        raise TransportDenied("dns_address_invalid") from exc
    return addresses

def _resolve_public_addresses(host, timeout=8):
    return resolve_public_addresses(host, timeout)

def _parse_https_url(url):
    try:
        parsed = urlsplit(url)
        port = parsed.port
    except (TypeError, ValueError) as exc:
        raise TransportDenied("url_invalid") from exc
    if parsed.scheme.lower() != "https" or not parsed.hostname:
        raise TransportDenied("https_required")
    if parsed.username is not None or parsed.password is not None:
        raise TransportDenied("url_credentials_forbidden")
    if port not in (None, 443):
        raise TransportDenied("nonstandard_port_forbidden")
    host = parsed.hostname.rstrip(".").lower()
    if not host or any(ch.isspace() for ch in host):
        raise TransportDenied("hostname_invalid")
    path = parsed.path or "/"
    if parsed.query:
        path += "?" + parsed.query
    return parsed, host, path

def _origin(parsed):
    return ("https", (parsed.hostname or "").rstrip(".").lower(), parsed.port or 443)

class PinnedHTTPSClient:
    def __init__(self, resolver=None, connection_factory=None, timeout=8, max_bytes=1_500_000, max_redirects=3):
        if not isinstance(timeout, (int, float)) or timeout <= 0:
            raise ValueError("timeout must be positive")
        if not isinstance(max_bytes, int) or max_bytes < 1:
            raise ValueError("max_bytes must be a positive integer")
        if not isinstance(max_redirects, int) or max_redirects < 0:
            raise ValueError("max_redirects must be a non-negative integer")
        self.resolver = resolver or (lambda host: _resolve_public_addresses(host, timeout))
        self.connection_factory = connection_factory or (
            lambda host, ip, port, timeout: _PinnedHTTPSConnection(host, ip, port, timeout)
        )
        self.timeout, self.max_bytes, self.max_redirects = timeout, max_bytes, max_redirects

    def fetch(self, url, *, max_bytes=None, expected_content_types=None):
        parsed, _, _ = _parse_https_url(url)
        expected_origin = _origin(parsed)
        current = url
        redirects = 0
        limit = self.max_bytes if max_bytes is None else max_bytes
        if not isinstance(limit, int) or limit < 1:
            raise ValueError("max_bytes must be a positive integer")
        while True:
            current_parsed, host, path = _parse_https_url(current)
            if _origin(current_parsed) != expected_origin:
                raise TransportDenied("cross_origin_redirect_blocked")
            try:
                addresses = self.resolver(host)
            except (OSError, ValueError) as exc:
                raise TransportDenied("dns_resolution_failed") from exc
            if not addresses:
                raise TransportDenied("dns_resolution_empty")
            try:
                if any(not ipaddress.ip_address(address).is_global for address in addresses):
                    raise TransportDenied("destination_not_public")
            except ValueError as exc:
                raise TransportDenied("dns_address_invalid") from exc
            connection = self.connection_factory(host, addresses[0], 443, self.timeout)
            try:
                connection.request("GET", path, headers={
                    "Host": host, "User-Agent": BOT_TOKEN + "/1.0",
                    "Accept": "text/html,application/xhtml+xml,text/plain;q=0.9",
                    "Connection": "close",
                })
                response = connection.getresponse()
                status = response.status
                content_type = response.getheader("Content-Type", "")
                location = response.getheader("Location")
                if status in REDIRECT_STATUSES:
                    if not location:
                        raise TransportDenied("redirect_without_location")
                    if redirects >= self.max_redirects:
                        raise TransportDenied("redirect_limit_exceeded")
                    next_url = urljoin(current, location)
                    next_parsed, _, _ = _parse_https_url(next_url)
                    if _origin(next_parsed) != expected_origin:
                        raise TransportDenied("cross_origin_redirect_blocked")
                    current = next_url
                    redirects += 1
                    continue
                if expected_content_types and not any(
                    content_type.split(";", 1)[0].strip().lower() == item.lower()
                    for item in expected_content_types
                ):
                    raise TransportDenied("content_type_invalid")
                length = response.getheader("Content-Length")
                if length is not None:
                    try:
                        if int(length) > limit:
                            raise TransportDenied("response_too_large")
                    except ValueError as exc:
                        raise TransportDenied("content_length_invalid") from exc
                chunks, total = [], 0
                while True:
                    chunk = response.read(min(65536, limit + 1 - total))
                    if not chunk:
                        break
                    total += len(chunk)
                    if total > limit:
                        raise TransportDenied("response_too_large")
                    chunks.append(chunk)
                return {"status": status, "content_type": content_type,
                        "body": b"".join(chunks), "url": current, "redirects": redirects}
            finally:
                connection.close()

    def fetch_robots(self, origin):
        parsed, _, _ = _parse_https_url(origin)
        canonical = "https://" + parsed.hostname.rstrip(".").lower()
        result = self.fetch(canonical + "/robots.txt", max_bytes=64 * 1024,
                            expected_content_types=["text/plain"])
        if result["status"] != 200:
            raise TransportDenied("robots_http_status_denied")
        body = result["body"].decode("utf-8-sig", "replace")
        if not any(line.split("#", 1)[0].strip().lower().startswith("user-agent:")
                   for line in body.splitlines()):
            raise TransportDenied("robots_policy_missing")
        parser = RobotFileParser()
        parser.set_url(canonical + "/robots.txt")
        parser.parse(body.splitlines())
        return {"allowed": True, "origin": canonical, "body": body,
                "parser": parser, "crawl_delay": parser.crawl_delay(BOT_TOKEN) or 0}

    def fetch_page(self, url, robots_policy):
        if not isinstance(robots_policy, dict) or robots_policy.get("allowed") is not True:
            raise TransportDenied("robots_policy_required")
        parsed, _, _ = _parse_https_url(url)
        if _origin(parsed) != _origin(urlsplit(robots_policy["origin"])):
            raise TransportDenied("cross_origin_page_blocked")
        if not robots_policy["parser"].can_fetch(BOT_TOKEN, url):
            raise TransportDenied("robots_path_disallowed")
        result = self.fetch(url, expected_content_types=["text/html", "application/xhtml+xml"])
        if result["status"] != 200:
            raise TransportDenied("page_http_status_denied")
        return result
