import tempfile, unittest
from unittest.mock import patch
from pathlib import Path
from scripts.publisher_discovery_pipeline import (
    normalize_domain, same_origin, evidence_present, parse_html, init_db, ingest, validate_extraction, official_ad_urls, normalize_confidence, safe_get, FIELDS, contains_monetary_data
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
            {"field":"audience","value":"Business readers","evidence_quote":"This unsupported quote is not on the source"}],
            "confidence":0.9}
        facts,rejected=validate_extraction(obj,source)
        self.assertEqual(len(facts),1)
        self.assertEqual(rejected,1)

    def test_monetary_fields_and_values_are_rejected(self):
        self.assertNotIn("pricing", FIELDS)
        self.assertNotIn("budget", FIELDS)
        self.assertNotIn("currency", FIELDS)
        self.assertTrue(contains_monetary_data("€250 per placement"))
        self.assertTrue(contains_monetary_data("USD 500 monthly"))
        self.assertFalse(contains_monetary_data("Sponsored newsletter"))
        source = "Advertise with us for €250 per placement."
        payload = {"facts": [{"field": "advertising_product", "value": "€250 per placement", "evidence_quote": "Advertise with us for €250 per placement"}], "confidence": 0.9}
        accepted, rejected = validate_extraction(payload, source)
        self.assertEqual(accepted, [])
        self.assertEqual(rejected, 1)

    def test_rate_card_and_pricing_only_phrases_are_rejected(self):
        self.assertTrue(contains_monetary_data("Rates available upon request"))
        self.assertTrue(contains_monetary_data("Download our rate card"))
        self.assertTrue(contains_monetary_data("Pricing information is available here"))
        source = "Our advertising rates are available upon request."
        payload = {"facts": [{"field": "advertising_product", "value": "Advertising rates available upon request", "evidence_quote": source}], "confidence": 0.9}
        accepted, rejected = validate_extraction(payload, source)
        self.assertEqual(accepted, [])
        self.assertEqual(rejected, 1)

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

if __name__=="__main__": unittest.main()
