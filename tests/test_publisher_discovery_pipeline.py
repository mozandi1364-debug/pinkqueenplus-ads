import tempfile, unittest
from unittest.mock import patch
from pathlib import Path
from scripts.publisher_discovery_pipeline import (
    normalize_domain, same_origin, evidence_present, parse_html, init_db, ingest, validate_extraction, official_ad_urls, normalize_confidence, safe_get, build_parser, process_domain, contains_monetary_data
)

class PipelineTests(unittest.TestCase):
    def test_domain_normalization(self):
        self.assertEqual(normalize_domain("https://www.example.com/news"),"example.com")
        self.assertIsNone(normalize_domain("http://example.com"))
        self.assertIsNone(normalize_domain("https://user:pass@example.com"))
        self.assertIsNone(normalize_domain("localhost"))

    def test_same_origin_and_redirect_boundary(self):
        self.assertTrue(same_origin("https://example.com/advertise","https://example.com"))
        self.assertTrue(same_origin("https://www.example.com/advertise","https://example.com"))
        self.assertFalse(same_origin("https://evil.example/advertise","https://example.com"))
        self.assertFalse(same_origin("http://example.com/advertise","https://example.com"))

    def test_html_extracts_official_ad_links(self):
        html='<html><a href="/advertise/">Advertising opportunities</a><script>hidden</script><p>We offer sponsored newsletters.</p></html>'
        text,links=parse_html(html,"https://example.com/about","https://example.com")
        self.assertIn("sponsored newsletters",text)
        self.assertEqual(links,["https://example.com/advertise/"])

    def test_direct_official_ad_page_is_a_valid_source_url(self):
        self.assertEqual(official_ad_urls("https://example.com/advertise/", [], "https://example.com"),
                         ["https://example.com/advertise/"])

    def test_exact_quote_validation_discards_hallucinated_facts(self):
        source="Our publication offers sponsored newsletters to industry readers."
        obj={"facts":[
            {"field":"advertising_product","value":"Sponsored newsletters","evidence_quote":"offers sponsored newsletters to industry readers"},
            {"field":"audience","value":"Industry readers","evidence_quote":"This unsupported quote is not on the source"}],
            "confidence":0.9}
        facts,rejected=validate_extraction(obj,source)
        self.assertEqual(len(facts),1)
        self.assertEqual(rejected,1)

    def test_confidence_percentage_is_normalized(self):
        self.assertEqual(normalize_confidence({"confidence":100})["confidence"],1.0)
        self.assertEqual(normalize_confidence({"confidence":0.75})["confidence"],0.75)
        self.assertEqual(normalize_confidence({"confidence":120})["confidence"],120)

    def test_schema_validation_rejects_missing_required_fields(self):
        with self.assertRaises(Exception):
            validate_extraction({"facts":[]}, "A source page with enough text to validate this case.")


    def test_safe_get_rejects_partial_content_response(self):
        class FakeClient:
            def __init__(self, **kwargs): pass
            def fetch(self, *args, **kwargs):
                return {"status": 206, "url": "https://example.com/advertise",
                        "body": b"<p>Partial advertising content</p>"}
        with patch("scripts.publisher_discovery_pipeline.PinnedHTTPSClient", FakeClient):
            data, error = safe_get(None, "https://example.com/advertise",
                                   "https://example.com", 5)
        self.assertIsNone(data)
        self.assertEqual(error, "http_206")

    def test_seed_ingestion_is_resumable_and_deduplicated(self):
        with tempfile.TemporaryDirectory() as tmp:
            seed=Path(tmp)/"seeds.txt"; seed.write_text("example.com\nhttps://www.example.com\ninvalid\n",encoding="utf-8")
            db=init_db(Path(tmp)/"state.db")
            first=ingest(db,seed); second=ingest(db,seed)
            self.assertEqual(first,{"seeds_added":1,"duplicate_seeds":1,"invalid_seeds":1})
            self.assertEqual(second,{"seeds_added":0,"duplicate_seeds":2,"invalid_seeds":1})
            self.assertEqual(db.execute("SELECT COUNT(*) FROM jobs").fetchone()[0],1)
            db.close()

    def test_deterministic_mode_is_default_and_local_ai_requires_opt_in(self):
        self.assertFalse(build_parser().parse_args(["seeds.txt"]).use_local_ai)
        self.assertTrue(build_parser().parse_args(["seeds.txt", "--use-local-ai"]).use_local_ai)

    def test_process_domain_uses_deterministic_default_without_calling_ollama(self):
        import argparse
        from scripts.publisher_discovery_pipeline import PATHS
        class AllowedRobots:
            def crawl_delay(self, agent): return None
            def can_fetch(self, agent, url): return True
        with tempfile.TemporaryDirectory() as tmp:
            db = init_db(Path(tmp) / "state.db")
            args = build_parser().parse_args(["seeds.txt", "--delay", "0", "--max-pages-per-domain", "1"])
            counters = {key: 0 for key in [
                "page_errors", "http_requests", "robots_fetched", "robots_disallowed",
                "pages_fetched", "page_not_found", "ai_errors", "invalid_or_unsupported_facts",
                "duplicate_records", "evidence_quotes", "prospects_added"
            ]}
            counters["page_error_reasons"] = {}
            with patch("scripts.publisher_discovery_pipeline.public_host", return_value=True), \
                 patch("scripts.publisher_discovery_pipeline.robots_for", return_value=(AllowedRobots(), "fetched", None)), \
                 patch("scripts.publisher_discovery_pipeline.safe_get", return_value=(
                     ("https://example.com/advertise", "<p>Advertise with us through sponsored newsletters.</p>"), None
                 )), \
                 patch("scripts.publisher_discovery_pipeline.time.sleep"), \
                 patch("scripts.publisher_discovery_pipeline.ollama_extract", side_effect=AssertionError("Ollama must be opt-in")):
                process_domain(db, "example.com", args, counters)
            row = db.execute("SELECT status, facts_json FROM results").fetchone()
            self.assertIsNotNone(row)
            self.assertEqual(row["status"], "prospect_needs_human_review")
            self.assertIn("sponsored newsletters", row["facts_json"])
            self.assertEqual(counters["prospects_added"], 1)
            db.close()

    def test_monetary_values_are_rejected_even_when_quote_is_exact(self):
        source = "Advertise with us. Sponsored newsletters are available for €250 per placement."
        obj = {"facts": [{
            "field": "advertising_product",
            "value": "Sponsored newsletters for €250",
            "evidence_quote": "Sponsored newsletters are available for €250 per placement"
        }], "confidence": 0.9}
        facts, rejected = validate_extraction(obj, source)
        self.assertEqual(facts, [])
        self.assertEqual(rejected, 1)
        self.assertTrue(contains_monetary_data("€250 per placement"))
        self.assertTrue(contains_monetary_data("500 USD"))
        self.assertTrue(contains_monetary_data("250€ per placement"))
        self.assertTrue(contains_monetary_data("250 € per placement"))
        self.assertTrue(contains_monetary_data("250 per ad"))
        self.assertTrue(contains_monetary_data("EUR 250 per story"))
        self.assertFalse(contains_monetary_data("Sponsored newsletters"))

    def test_pricing_is_not_an_allowed_extraction_field(self):
        from scripts.publisher_discovery_pipeline import FIELDS
        self.assertNotIn("pricing", FIELDS)
        with self.assertRaises(Exception):
            validate_extraction({
                "facts": [{"field": "pricing", "value": "$500", "evidence_quote": "Pricing starts at $500 per placement"}],
                "confidence": 0.9
            }, "Pricing starts at $500 per placement")

    def test_deterministic_extractor_creates_review_candidate_from_exact_evidence(self):
        from scripts.publisher_discovery_pipeline import deterministic_extract
        source = "Advertise with us through sponsored newsletters for our readers."
        result = deterministic_extract(
            source,
            "https://example.com/about",
            ["https://example.com/advertise"],
            "https://example.com"
        )
        self.assertIsNotNone(result)
        self.assertEqual(result["status"], "prospect_needs_human_review")
        self.assertEqual(result["advertising_url"], "https://example.com/advertise")
        self.assertTrue(result["evidence_quotes"])
        self.assertNotIn("pricing", result)

    def test_deterministic_extractor_rejects_missing_exact_ad_evidence_or_official_url(self):
        from scripts.publisher_discovery_pipeline import deterministic_extract
        self.assertIsNone(deterministic_extract(
            "We are a publication for everyone.",
            "https://example.com/about",
            ["https://example.com/advertise"],
            "https://example.com"
        ))
        self.assertIsNone(deterministic_extract(
            "Advertise with us through sponsored newsletters.",
            "https://example.com/about",
            ["https://evil.example/advertise"],
            "https://example.com"
        ))

if __name__ == "__main__":
    unittest.main()
