import unittest
from unittest.mock import patch
from scripts.safe_publisher_transport import PinnedHTTPSClient, TransportDenied, _PinnedHTTPSConnection

class FakeResponse:
    def __init__(self, status=200, headers=None, body=b"ok"):
        self.status = status
        self.headers = headers or {"Content-Type": "text/html; charset=utf-8"}
        self.body = body
        self.closed = False
    def getheader(self, name, default=None):
        return self.headers.get(name, default)
    def read(self, amount=-1):
        if not self.body:
            return b""
        if amount < 0:
            data, self.body = self.body, b""
        else:
            data, self.body = self.body[:amount], self.body[amount:]
        return data

class FakeConnection:
    def __init__(self, response, calls):
        self.response, self.calls = response, calls
    def request(self, method, path, headers=None):
        self.calls.append((method, path, headers))
    def getresponse(self):
        return self.response
    def close(self):
        pass

class SafePublisherTransportTests(unittest.TestCase):
    def test_connection_uses_the_validated_public_ip_not_a_second_dns_lookup(self):
        calls = []
        client = PinnedHTTPSClient(
            resolver=lambda host: ["93.184.216.34"],
            connection_factory=lambda host, ip, port, timeout: (
                calls.append(("connect", host, ip, port)) or FakeConnection(FakeResponse(), calls)
            ),
        )
        result = client.fetch("https://publisher.example/advertise")
        self.assertEqual(result["status"], 200)
        self.assertEqual(calls[0], ("connect", "publisher.example", "93.184.216.34", 443))

    def test_mixed_public_and_private_dns_answers_fail_before_connect(self):
        calls = []
        client = PinnedHTTPSClient(
            resolver=lambda host: ["93.184.216.34", "127.0.0.1"],
            connection_factory=lambda *args: calls.append(args),
        )
        with self.assertRaises(TransportDenied) as error:
            client.fetch("https://publisher.example/")
        self.assertEqual(error.exception.reason, "destination_not_public")
        self.assertEqual(calls, [])

    def test_rejects_non_https_credentials_and_nonstandard_ports(self):
        client = PinnedHTTPSClient(resolver=lambda host: ["93.184.216.34"])
        for url in (
            "http://publisher.example/",
            "https://user:pass@publisher.example/",
            "https://publisher.example:8443/",
        ):
            with self.subTest(url=url), self.assertRaises(TransportDenied):
                client.fetch(url)

    def test_cross_origin_redirect_is_rejected_without_following(self):
        calls = []
        def factory(host, ip, port, timeout):
            response = FakeResponse(302, {"Location": "https://evil.example/steal"})
            return FakeConnection(response, calls)
        client = PinnedHTTPSClient(
            resolver=lambda host: ["93.184.216.34"],
            connection_factory=factory,
        )
        with self.assertRaises(TransportDenied) as error:
            client.fetch("https://publisher.example/")
        self.assertEqual(error.exception.reason, "cross_origin_redirect_blocked")
        self.assertEqual(len(calls), 1)

    def test_redirect_limit_is_enforced(self):
        calls = []
        client = PinnedHTTPSClient(
            resolver=lambda host: ["93.184.216.34"],
            connection_factory=lambda host, ip, port, timeout: FakeConnection(
                FakeResponse(302, {"Location": "/next"}), calls
            ),
            max_redirects=2,
        )
        with self.assertRaises(TransportDenied) as error:
            client.fetch("https://publisher.example/")
        self.assertEqual(error.exception.reason, "redirect_limit_exceeded")
        self.assertEqual(len(calls), 3)

    def test_streaming_body_limit_is_enforced(self):
        client = PinnedHTTPSClient(
            resolver=lambda host: ["93.184.216.34"],
            connection_factory=lambda *args: FakeConnection(
                FakeResponse(200, {"Content-Type": "text/html"}, b"x" * 20), []
            ),
            max_bytes=10,
        )
        with self.assertRaises(TransportDenied) as error:
            client.fetch("https://publisher.example/")
        self.assertEqual(error.exception.reason, "response_too_large")

    def test_robots_missing_or_wrong_content_type_fails_closed(self):
        for response in (
            FakeResponse(404, {"Content-Type": "text/plain"}, b""),
            FakeResponse(200, {"Content-Type": "application/json"}, b"{}"),
        ):
            client = PinnedHTTPSClient(
                resolver=lambda host: ["93.184.216.34"],
                connection_factory=lambda *args: FakeConnection(response, []),
            )
            with self.subTest(status=response.status, headers=response.headers):
                with self.assertRaises(TransportDenied):
                    client.fetch_robots("https://publisher.example")

    def test_robots_policy_must_allow_page_before_second_request(self):
        calls = []
        responses = [
            FakeResponse(200, {"Content-Type": "text/plain"}, b"User-agent: *\nDisallow: /private"),
        ]
        def factory(host, ip, port, timeout):
            calls.append((host, ip, port))
            return FakeConnection(responses.pop(0), [])
        client = PinnedHTTPSClient(
            resolver=lambda host: ["93.184.216.34"],
            connection_factory=factory,
        )
        policy = client.fetch_robots("https://publisher.example")
        with self.assertRaises(TransportDenied) as error:
            client.fetch_page("https://publisher.example/private/offer", policy)
        self.assertEqual(error.exception.reason, "robots_path_disallowed")
        self.assertEqual(len(calls), 1)

    def test_allowed_page_is_fetched_only_after_valid_robots(self):
        calls = []
        responses = [
            FakeResponse(200, {"Content-Type": "text/plain"}, b"User-agent: *\nAllow: /"),
            FakeResponse(200, {"Content-Type": "text/html"}, b"<p>Advertising</p>"),
        ]
        def factory(host, ip, port, timeout):
            calls.append((host, ip, port))
            return FakeConnection(responses.pop(0), [])
        client = PinnedHTTPSClient(
            resolver=lambda host: ["93.184.216.34"],
            connection_factory=factory,
        )
        policy = client.fetch_robots("https://publisher.example")
        page = client.fetch_page("https://publisher.example/advertise", policy)
        self.assertEqual(page["status"], 200)
        self.assertEqual(len(calls), 2)


    def test_real_connection_dials_the_validated_ip_and_uses_hostname_for_tls(self):
        class RawSocket:
            def close(self): pass
        class TLSContext:
            def __init__(self): self.server_name = None
            def wrap_socket(self, raw, server_hostname):
                self.server_name = server_hostname
                return raw
        connection = _PinnedHTTPSConnection("publisher.example", "93.184.216.34", 443, 5)
        context = TLSContext()
        connection._context = context
        with patch("scripts.safe_publisher_transport.socket.create_connection", return_value=RawSocket()) as dial:
            connection.connect()
        dial.assert_called_once_with(("93.184.216.34", 443), 5)
        self.assertEqual(context.server_name, "publisher.example")
        connection.close()

    def test_dns_resolution_failure_is_denied(self):
        def broken_resolver(host):
            raise OSError("temporary DNS failure")
        client = PinnedHTTPSClient(resolver=broken_resolver)
        with self.assertRaises(TransportDenied) as error:
            client.fetch("https://publisher.example/")
        self.assertEqual(error.exception.reason, "dns_resolution_failed")


    def test_partial_robots_response_is_denied(self):
        response = FakeResponse(206, {"Content-Type": "text/plain"}, b"User-agent: *\\nAllow: /")
        client = PinnedHTTPSClient(
            resolver=lambda host: ["93.184.216.34"],
            connection_factory=lambda *args: FakeConnection(response, []),
        )
        with self.assertRaises(TransportDenied) as error:
            client.fetch_robots("https://publisher.example")
        self.assertEqual(error.exception.reason, "robots_http_status_denied")

    def test_invalid_transport_limits_are_rejected(self):
        with self.assertRaises(ValueError):
            PinnedHTTPSClient(timeout=0)
        with self.assertRaises(ValueError):
            PinnedHTTPSClient(max_bytes=0)
        with self.assertRaises(ValueError):
            PinnedHTTPSClient(max_redirects=-1)
        client = PinnedHTTPSClient(resolver=lambda host: ["93.184.216.34"])
        with self.assertRaises(ValueError):
            client.fetch("https://publisher.example/", max_bytes=-1)


    def test_dns_resolution_is_wall_clock_bounded(self):
        import time
        from scripts.safe_publisher_transport import _bounded_getaddrinfo
        def slow_resolver(*args, **kwargs):
            time.sleep(0.25)
            return []
        started = time.monotonic()
        with self.assertRaises(TransportDenied) as error:
            _bounded_getaddrinfo("publisher.example", 443, timeout=0.05, resolver=slow_resolver)
        elapsed = time.monotonic() - started
        self.assertEqual(error.exception.reason, "dns_resolution_timeout")
        self.assertLess(elapsed, 0.20)


    def test_dns_resolver_concurrency_is_capped(self):
        import threading
        import time
        from scripts.safe_publisher_transport import _bounded_getaddrinfo
        release = threading.Event()
        started = []
        def blocked_resolver(*args, **kwargs):
            started.append(True)
            release.wait(1)
            return []
        workers = []
        try:
            for _ in range(4):
                worker = threading.Thread(
                    target=lambda: self.assertRaises(
                        TransportDenied,
                        _bounded_getaddrinfo,
                        "publisher.example", 443, 0.03, blocked_resolver
                    )
                )
                workers.append(worker)
                worker.start()
            deadline = time.monotonic() + 0.2
            while len(started) < 4 and time.monotonic() < deadline:
                time.sleep(0.005)
            self.assertEqual(len(started), 4)
            with self.assertRaises(TransportDenied) as error:
                _bounded_getaddrinfo("publisher.example", 443, 0.03, blocked_resolver)
            self.assertEqual(error.exception.reason, "dns_resolution_capacity_exhausted")
        finally:
            release.set()
            for worker in workers:
                worker.join(0.2)

if __name__ == "__main__":
    unittest.main()