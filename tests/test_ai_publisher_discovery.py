import csv
import json
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from urllib.error import HTTPError, URLError
from unittest.mock import patch

from scripts.ai_publisher_discovery import (
    PageParser,
    SameHostRedirect,
    domains_in_documents,
    exact_evidence,
    export_artifacts,
    load_seeds,
    make_record,
    normalize_domain,
    partition_for,
    process,
    queue_add,
    queue_finish,
    queue_init,
    queue_take,
    validate_record,
    fetch_with_retry,
    import_known_domains,
    ingest_seed_file,
    is_official_ad_page_url,
    discover_official_ad_links,
    EMAIL_RE,
    OBFUSCATED_EMAIL_RE,
)


class PipelineTests(unittest.TestCase):
    def test_normalize_domain(self):
        self.assertEqual(normalize_domain("HTTPS://www.example.com/path"), "example.com")
        self.assertEqual(normalize_domain("https://münich.example"), "xn--mnich-kva.example")
        self.assertIsNone(normalize_domain("http://example.com"))
        self.assertIsNone(normalize_domain("not a domain"))

    def test_seed_dedup_and_limit(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "seeds.txt"
            path.write_text("example.com\nwww.example.com\n#skip\nother.org\n")
            self.assertEqual(load_seeds(path, 1), ["example.com"])
            self.assertEqual(load_seeds(path, 5), ["example.com", "other.org"])

    def test_evidence_requires_advertising_opportunity_language(self):
        text = "Publishers can request a media kit with advertising opportunities."
        quote = exact_evidence(text)
        self.assertIn(quote, text)
        self.assertTrue(quote)
        self.assertEqual(exact_evidence("An article about advertising history."), "")
        self.assertEqual(
            exact_evidence("We do not offer advertising opportunities or sponsorship."),
            "",
        )
        self.assertEqual(exact_evidence("There is no advertising on this page."), "")
        self.assertEqual(
            exact_evidence("We are not accepting sponsorship opportunities."),
            "",
        )
        self.assertEqual(
            exact_evidence("Advertising partnerships are no longer available."),
            "",
        )

    def test_evidence_omits_contact_details(self):
        text = "Advertise with us. Contact editor@example.org for details."
        excerpt = exact_evidence(text)
        self.assertIn("Advertise with us", excerpt)
        self.assertNotRegex(excerpt, EMAIL_RE)

    def test_evidence_excerpt_is_limited_to_25_words(self):
        text = "Advertise with us. " + " ".join(["audience"] * 40)
        excerpt = exact_evidence(text)
        self.assertIn("Advertise with us", excerpt)
        self.assertLessEqual(len(excerpt.split()), 25)

    def test_evidence_redacts_obfuscated_email_addresses(self):
        text = "Advertise with us. For sales inquiries contact sales[at]gizmodo.com."
        excerpt = exact_evidence(text)
        self.assertIn("Advertise with us", excerpt)
        self.assertIn("[contact omitted]", excerpt)
        self.assertNotRegex(excerpt, OBFUSCATED_EMAIL_RE)

    def test_html_parser_captures_visible_title_text_and_links(self):
        parser = PageParser()
        parser.feed(
            "<title>Example Journal</title><script>advertising opportunities</script>"
            "<style>.advertise { color:red }</style><a href='/advertise'>Advertise with us</a>"
        )
        self.assertIn("Example Journal", " ".join(parser.title_parts))
        self.assertEqual(parser.links[0][0], "/advertise")
        self.assertNotIn("advertising opportunities", " ".join(parser.text))
        self.assertNotIn(".advertise", " ".join(parser.text))

    def test_official_ad_page_url_detection(self):
        self.assertTrue(is_official_ad_page_url("https://publisher.example/advertise/"))
        self.assertTrue(is_official_ad_page_url("https://publisher.example/mediakit/"))
        self.assertTrue(is_official_ad_page_url("https://publisher.example/advertising-opportunities/"))
        self.assertFalse(is_official_ad_page_url("https://publisher.example/sponsored/story-title/"))
        self.assertFalse(is_official_ad_page_url("https://publisher.example/sponsor/client/story/"))

    def test_evidence_qualified_record_requires_provenance_and_robots_permission(self):
        record = make_record(
            "publisher.example",
            "https://publisher.example/advertise",
            "evidence_qualified_prospect",
            "Advertise with us through our media kit.",
            "allowed",
            "success",
            "2026-01-01T00:00:00Z",
            {"source": "user_supplied_seed", "seed_file": "seeds.txt"},
        )
        self.assertIs(validate_record(record), record)
        invalid = dict(record, robots_result="disallowed")
        with self.assertRaisesRegex(ValueError, "robots_permission"):
            validate_record(invalid)
        invalid = dict(record, provenance={})
        with self.assertRaisesRegex(ValueError, "provenance"):
            validate_record(invalid)

    def test_record_rejects_contacts_and_confirmed_inventory(self):
        record = make_record(
            "publisher.example",
            "https://publisher.example/advertise",
            "evidence_qualified_prospect",
            "Advertise with us through our media kit.",
            "allowed",
            "success",
            "2026-01-01T00:00:00Z",
            {"source": "user_supplied_seed"},
        )
        with self.assertRaisesRegex(ValueError, "contact_details"):
            validate_record(dict(record, evidence_excerpt="Advertise with us: editor@example.org"))
        with self.assertRaisesRegex(ValueError, "contact_details"):
            validate_record(dict(record, evidence_excerpt="Advertise with us. Contact sales[at]gizmodo.com"))
        with self.assertRaisesRegex(ValueError, "evidence_excerpt_too_long"):
            validate_record(dict(record, evidence_excerpt=" ".join(["advertising"] * 26)))
        with self.assertRaisesRegex(ValueError, "unconfirmed"):
            validate_record(dict(record, inventory_status="confirmed"))

    def test_cross_host_redirect_is_rejected_but_www_is_allowed(self):
        import urllib.request

        handler = SameHostRedirect()
        request = urllib.request.Request("https://example.com/start")
        with self.assertRaises(ValueError):
            handler.redirect_request(request, None, 302, "Found", {}, "https://other.example/path")
        redirected = handler.redirect_request(
            request, None, 301, "Moved", {}, "https://www.example.com/robots.txt"
        )
        self.assertEqual(redirected.full_url, "https://www.example.com/robots.txt")

    def test_http_retry_counts_each_attempt(self):
        counter = [0]
        with patch(
            "scripts.ai_publisher_discovery.fetch",
            side_effect=[URLError("temporary"), (200, "https://example.com/", "ok")],
        ), patch("scripts.ai_publisher_discovery.time.sleep"):
            result = fetch_with_retry("https://example.com/", 2, 1024, attempt_counter=counter)
        self.assertEqual(result, (200, "https://example.com/", "ok"))
        self.assertEqual(counter, [2])

    def test_http_retry_honors_numeric_retry_after(self):
        counter = [0]
        temporary = HTTPError(
            "https://example.com/", 429, "Too Many Requests", {"Retry-After": "0"}, None
        )
        with patch(
            "scripts.ai_publisher_discovery.fetch",
            side_effect=[temporary, (200, "https://example.com/", "ok")],
        ), patch("scripts.ai_publisher_discovery.time.sleep") as sleep:
            result = fetch_with_retry("https://example.com/", 2, 1024, attempt_counter=counter)
        self.assertEqual(result[0], 200)
        sleep.assert_called_once_with(0.0)
        self.assertEqual(counter, [2])

    def test_retry_respects_robots_pacing(self):
        counter = [0]
        temporary = URLError("temporary")
        with patch(
            "scripts.ai_publisher_discovery.fetch",
            side_effect=[temporary, (200, "https://example.com/", "ok")],
        ), patch("scripts.ai_publisher_discovery.time.sleep") as sleep:
            result = fetch_with_retry(
                "https://example.com/",
                2,
                1024,
                attempt_counter=counter,
                pace_seconds=3,
            )
        self.assertEqual(result[0], 200)
        sleep.assert_called_once_with(3)

    def test_http_retry_does_not_override_long_server_retry_after(self):
        counter = [0]
        temporary = HTTPError(
            "https://example.com/", 429, "Too Many Requests", {"Retry-After": "600"}, None
        )
        with patch(
            "scripts.ai_publisher_discovery.fetch", side_effect=[temporary]
        ), patch("scripts.ai_publisher_discovery.time.sleep") as sleep:
            with self.assertRaises(HTTPError):
                fetch_with_retry("https://example.com/", 2, 1024, attempt_counter=counter)
        sleep.assert_not_called()
        self.assertEqual(counter, [1])

    def test_non_official_page_text_does_not_qualify(self):
        class Robots:
            def can_fetch(self, agent, url):
                return True

            def crawl_delay(self, agent):
                return None

            def request_rate(self, agent):
                return None

        args = SimpleNamespace(
            timeout=1, delay=0, max_bytes=1024, ollama_model="", ollama_url="", seeds="seeds.txt"
        )

        def fake_fetch(url, timeout, max_bytes):
            if url == "https://example.com/":
                return 200, url, "<title>Example</title><p>Advertise with us through our media kit.</p>"
            raise HTTPError(url, 404, "Not Found", {}, None)

        with patch(
            "scripts.ai_publisher_discovery.robots_for", return_value=(Robots(), "fetched", None, 1)
        ), patch("scripts.ai_publisher_discovery.fetch", side_effect=fake_fetch):
            result = process("example.com", args, {})
        self.assertEqual(result["metrics"]["evidence"], 0)
        self.assertEqual(result["records"][0]["stage"], "discovered_public_page")


    def test_discovered_official_ad_pages_are_crawled_within_same_host(self):
        class Robots:
            def can_fetch(self, agent, url): return True
            def crawl_delay(self, agent): return None
            def request_rate(self, agent): return None
        args = SimpleNamespace(
            timeout=1, delay=0, max_bytes=1024, ollama_model="", ollama_url="", seeds="seeds.txt"
        )
        visited = []
        def fake_fetch(url, timeout, max_bytes):
            visited.append(url)
            if url == "https://example.com/":
                return 200, url, '<a href="/media-kit/creators/">Media Kit</a>'
            if url == "https://example.com/media-kit/creators/":
                return 200, url, "<p>Advertise with us through our media kit.</p>"
            raise HTTPError(url, 404, "Not Found", {}, None)
        with patch(
            "scripts.ai_publisher_discovery.robots_for", return_value=(Robots(), "fetched", None, 1)
        ), patch("scripts.ai_publisher_discovery.fetch", side_effect=fake_fetch):
            result = process("example.com", args, {})
        self.assertIn("https://example.com/media-kit/creators/", visited)
        self.assertEqual(result["metrics"]["evidence"], 1)
        self.assertTrue(any(
            row["source_url"] == "https://example.com/media-kit/creators/"
            and row["stage"] == "evidence_qualified_prospect"
            for row in result["records"]
        ))

    def test_discovered_ad_links_reject_cross_host_and_generic_contact_links(self):
        links = [
            ("https://other.example/advertise/", "Advertise"),
            ("/contact/", "Contact us"),
            ("/media-kit/", "Media Kit"),
            ("http://example.com/advertise/", "Advertise"),
        ]
        found = discover_official_ad_links(links, "https://example.com/", "example.com")
        self.assertEqual(found, ["https://example.com/media-kit/"])

    def test_only_exact_evidence_on_official_page_qualifies(self):
        class Robots:
            def can_fetch(self, agent, url):
                return True

            def crawl_delay(self, agent):
                return None

            def request_rate(self, agent):
                return None

        args = SimpleNamespace(
            timeout=1, delay=0, max_bytes=1024, ollama_model="", ollama_url="", seeds="seeds.txt"
        )

        def fake_fetch(url, timeout, max_bytes):
            if url == "https://example.com/advertise":
                return 200, url, "<p>Advertise with us through our media kit.</p>"
            raise HTTPError(url, 404, "Not Found", {}, None)

        with patch(
            "scripts.ai_publisher_discovery.robots_for", return_value=(Robots(), "fetched", None, 1)
        ), patch("scripts.ai_publisher_discovery.fetch", side_effect=fake_fetch):
            result = process("example.com", args, {})
        self.assertEqual(result["metrics"]["evidence"], 1)
        self.assertEqual(result["records"][0]["stage"], "evidence_qualified_prospect")
        self.assertEqual(
            result["records"][0]["evidence_excerpt"],
            "Advertise with us through our media kit.",
        )

    def test_robots_disallowed_paths_are_never_fetched(self):
        class Robots:
            def can_fetch(self, agent, url):
                return False

            def crawl_delay(self, agent):
                return None

            def request_rate(self, agent):
                return None

        args = SimpleNamespace(
            timeout=1, delay=0, max_bytes=1024, ollama_model="", ollama_url="", seeds="seeds.txt"
        )
        with patch(
            "scripts.ai_publisher_discovery.robots_for", return_value=(Robots(), "fetched", None, 1)
        ), patch("scripts.ai_publisher_discovery.fetch") as fetch:
            result = process("example.com", args, {})
        fetch.assert_not_called()
        self.assertEqual(result["records"][0]["robots_result"], "disallowed")
        self.assertEqual(result["records"][0]["stage"], "domain_candidate")

    def test_document_dedup_uses_normalized_source_hosts(self):
        with tempfile.TemporaryDirectory() as directory:
            docs = Path(directory)
            (docs / "PUBLISHER_OPPORTUNITIES_BATCH_01.md").write_text(
                "https://www.publisher.example/advertise\n"
            )
            self.assertEqual(domains_in_documents(docs), {"publisher.example"})

    def test_partitioning_is_stable_and_covers_every_partition(self):
        domains = [f"site-{index}.example" for index in range(100)]
        buckets = [partition_for(domain, 8) for domain in domains]
        self.assertEqual(buckets, [partition_for(domain, 8) for domain in domains])
        self.assertEqual(set(buckets), set(range(8)))

    def test_sqlite_queue_resume_retry_backoff_and_idempotency(self):
        with tempfile.TemporaryDirectory() as directory:
            db_path = Path(directory) / "queue.sqlite3"
            db = queue_init(str(db_path))
            queue_add(db, ["a.example"])
            batch = queue_take(db, 1)
            self.assertEqual(batch, ["a.example"])
            db.close()

            db = queue_init(str(db_path))
            self.assertEqual(queue_take(db, 1), ["a.example"])
            summary = {
                "domain": "a.example",
                "status": "partial",
                "records": [],
                "errors": [{"reason": "temporary"}],
                "robots_error": None,
            }
            queue_finish(db, "a.example", summary, retry_base_seconds=0)
            self.assertEqual(queue_take(db, 1), ["a.example"])
            terminal = {
                "domain": "a.example",
                "status": "complete",
                "records": [],
                "errors": [],
                "robots_error": None,
            }
            queue_finish(db, "a.example", terminal)
            queue_add(db, ["a.example"])
            self.assertEqual(db.execute("SELECT COUNT(*) FROM discovery_queue").fetchone()[0], 1)
            self.assertEqual(db.execute("SELECT status FROM discovery_queue").fetchone()[0], "done")
            db.close()

    def test_queue_init_redacts_obfuscated_emails_from_saved_evidence(self):
        with tempfile.TemporaryDirectory() as directory:
            path = str(Path(directory) / "queue.sqlite3")
            db = queue_init(path)
            record = make_record(
                "gizmodo.com", "https://gizmodo.com/advertise-with-us",
                "evidence_qualified_prospect",
                "Advertise with us. Contact sales@gizmodo.com for details.",
                "allowed", "success", "2026-12-27T00:00:00Z",
                {"source": "user_supplied_seed", "seed_file": "seeds.txt"},
            )
            record["evidence_excerpt"] = "Advertise with us. Contact sales[at]gizmodo.com for details."
            db.execute(
                "INSERT INTO discovery_records(record_id,domain,stage,source_url,discovered_at,record_json) VALUES(?,?,?,?,?,?)",
                (record["record_id"],record["domain"],record["stage"],record["source_url"],record["discovered_at"],json.dumps(record)),
            )
            db.commit()
            db.close()
            db = queue_init(path)
            saved = json.loads(db.execute("SELECT record_json FROM discovery_records").fetchone()[0])
            self.assertIn("[contact omitted]", saved["evidence_excerpt"])
            self.assertNotIn("sales[at]gizmodo.com", saved["evidence_excerpt"])
            self.assertNotRegex(saved["evidence_excerpt"], OBFUSCATED_EMAIL_RE)
            db.close()

    def test_permanent_policy_and_transport_errors_are_blocked_not_retried(self):
        with tempfile.TemporaryDirectory() as directory:
            db = queue_init(str(Path(directory) / "queue.sqlite3"))
            queue_add(db, ["blocked.example", "forbidden.example", "retry.example"])
            batch = queue_take(db, 3)
            self.assertEqual(len(batch), 3)
            queue_finish(
                db,
                "blocked.example",
                {"domain": "blocked.example", "status": "partial", "records": [],
                 "errors": [{"reason": "cross_origin_redirect_blocked:blocked.example->other.example"}],
                 "robots_error": None},
                retry_base_seconds=0,
            )
            queue_finish(
                db,
                "forbidden.example",
                {"domain": "forbidden.example", "status": "partial", "records": [],
                 "errors": [{"reason": "HTTP Error 403: Forbidden"}], "robots_error": None},
                retry_base_seconds=0,
            )
            queue_finish(
                db,
                "retry.example",
                {"domain": "retry.example", "status": "partial", "records": [],
                 "errors": [{"reason": "temporary_timeout"}], "robots_error": None},
                retry_base_seconds=0,
            )
            states = dict(db.execute("SELECT domain,status FROM discovery_queue").fetchall())
            self.assertEqual(states["blocked.example"], "blocked")
            self.assertEqual(states["forbidden.example"], "blocked")
            self.assertEqual(states["retry.example"], "retry")
            self.assertEqual(queue_take(db, 5), ["retry.example"])
            db.close()

    def test_cached_permanent_retry_errors_are_migrated_to_blocked(self):
        with tempfile.TemporaryDirectory() as directory:
            path = str(Path(directory) / "queue.sqlite3")
            db = queue_init(path)
            queue_add(db, ["robots.example", "large.example", "temporary.example"])
            db.execute("UPDATE discovery_queue SET status='retry',last_error='robots_http_403' WHERE domain='robots.example'")
            db.execute("UPDATE discovery_queue SET status='retry',last_error='response_too_large' WHERE domain='large.example'")
            db.execute("UPDATE discovery_queue SET status='retry',last_error='temporary_timeout' WHERE domain='temporary.example'")
            db.commit()
            db.close()
            db = queue_init(path)
            states = dict(db.execute("SELECT domain,status FROM discovery_queue").fetchall())
            self.assertEqual(states["robots.example"], "blocked")
            self.assertEqual(states["large.example"], "blocked")
            self.assertEqual(states["temporary.example"], "retry")
            db.close()

    def test_retry_does_not_starve_other_domains_in_the_same_run(self):
        with tempfile.TemporaryDirectory() as directory:
            db = queue_init(str(Path(directory) / "queue.sqlite3"))
            queue_add(db, ["a.example", "b.example"])
            first = queue_take(db, 1)
            queue_finish(
                db,
                first[0],
                {"domain": first[0], "status": "partial", "records": [], "errors": [], "robots_error": None},
                retry_base_seconds=0,
            )
            second = queue_take(db, 1, excluded_domains=set(first))
            self.assertEqual(len(second), 1)
            self.assertNotEqual(first[0], second[0])
            db.close()

    def test_partial_with_one_record_is_still_retryable(self):
        with tempfile.TemporaryDirectory() as directory:
            db = queue_init(str(Path(directory) / "queue.sqlite3"))
            queue_add(db, ["partial.example"])
            queue_take(db, 1)
            summary = {
                "domain": "partial.example",
                "status": "partial",
                "records": [],
                "errors": [{"reason": "optional_path_forbidden"}],
                "robots_error": None,
                "robots_disallowed_paths": 0,
                "metrics": {"evidence": 1},
            }
            queue_finish(db, "partial.example", summary, retry_base_seconds=0)
            self.assertEqual(
                db.execute(
                    "SELECT status FROM discovery_queue WHERE domain='partial.example'"
                ).fetchone()[0],
                "retry",
            )
            db.close()

    def test_queue_partitions_are_disjoint(self):
        with tempfile.TemporaryDirectory() as directory:
            db = queue_init(str(Path(directory) / "queue.sqlite3"))
            domains = [f"site-{index}.example" for index in range(24)]
            queue_add(db, domains, partition_count=4)
            selected = []
            for partition in range(4):
                selected.extend(queue_take(db, 100, partition_index=partition))
            self.assertEqual(set(selected), set(domains))
            self.assertEqual(len(selected), len(set(selected)))
            db.close()

    def test_queue_partition_count_cannot_change_midstream(self):
        with tempfile.TemporaryDirectory() as directory:
            db = queue_init(str(Path(directory) / "queue.sqlite3"))
            queue_add(db, ["site.example"], partition_count=4)
            with self.assertRaisesRegex(ValueError, "partition_count_mismatch"):
                queue_add(db, ["other.example"], partition_count=8)
            db.close()

    def test_streaming_seed_ingestion_skips_duplicates_and_policy_denials(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            db = queue_init(str(root / "queue.sqlite3"))
            import_known_domains(db, ["documented.example"], "repository_batch")
            import_known_domains(db, ["denied.example"], "policy_denylist")
            seeds = root / "seeds.txt"
            seeds.write_text(
                "documented.example\ndenied.example\nnew.example\nnew.example\n"
            )
            counts = ingest_seed_file(db, str(seeds), partition_count=2)
            self.assertEqual(counts["seed_mentions"], 4)
            self.assertEqual(counts["duplicate_domains"], 1)
            self.assertEqual(counts["excluded_by_policy"], 1)
            self.assertEqual(counts["candidate_domains"], 1)
            self.assertEqual(counts["queue_conflicts"], 1)
            self.assertEqual(sum(db.execute("SELECT COUNT(*) FROM discovery_queue").fetchone()), 1)
            db.close()

    def test_existing_queue_entry_is_excluded_by_new_denylist(self):
        with tempfile.TemporaryDirectory() as directory:
            db = queue_init(str(Path(directory) / "queue.sqlite3"))
            queue_add(db, ["denied.example", "allowed.example"])
            import_known_domains(db, ["denied.example"], "policy_denylist")
            row = db.execute(
                "SELECT status FROM discovery_queue WHERE domain='denied.example'"
            ).fetchone()
            self.assertEqual(row[0], "excluded")
            self.assertEqual(
                queue_take(db, 10),
                ["allowed.example"],
            )
            db.close()

    def test_jsonl_csv_and_sqlite_exports_match(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            db = queue_init(str(root / "pilot.sqlite3"))
            record = make_record(
                "publisher.example",
                "https://publisher.example/advertise",
                "evidence_qualified_prospect",
                "Advertise with us through our media kit.",
                "allowed",
                "success",
                "2026-01-01T00:00:00Z",
                {"source": "user_supplied_seed", "seed_file": "seeds.txt"},
            )
            result = {
                "domain": "publisher.example",
                "status": "complete",
                "records": [record],
                "errors": [],
                "robots_error": None,
            }
            queue_add(db, ["publisher.example"])
            queue_take(db, 1)
            queue_finish(db, "publisher.example", result)
            queue_finish(db, "publisher.example", result)
            jsonl = root / "pilot.jsonl"
            csv_path = root / "pilot.csv"
            row_count = export_artifacts(db, jsonl, csv_path)
            self.assertEqual(row_count, 1)
            self.assertEqual(json.loads(jsonl.read_text()), record)
            self.assertNotIn("\r", csv_path.read_text())
            with csv_path.open(newline="") as source:
                csv_rows = list(csv.DictReader(source))
            self.assertEqual(csv_rows[0]["record_id"], record["record_id"])
            self.assertEqual(
                db.execute("SELECT COUNT(*) FROM discovery_records").fetchone()[0], 1
            )
            db.close()


if __name__ == "__main__":
    unittest.main()
