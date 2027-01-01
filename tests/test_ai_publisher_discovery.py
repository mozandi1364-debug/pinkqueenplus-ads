import unittest
from scripts.ai_publisher_discovery import (
    normalize_domain, parse_robots, robots_allowed, same_origin_url, evidence_is_present, extraction_schema, sanitize_extracted_text_fields, contains_monetary_data
)


class DiscoveryHelpersTest(unittest.TestCase):
    def test_domain_normalization_and_validation(self):
        self.assertEqual(normalize_domain("https://www.example.com/news"), "example.com")
        self.assertEqual(normalize_domain("example.com"), "example.com")
        self.assertIsNone(normalize_domain("http://example.com"))
        self.assertIsNone(normalize_domain("not a domain"))

    def test_robots_longest_match_and_allow_tie(self):
        rules = parse_robots("User-agent: *\nDisallow: /\nAllow: /advertise\nDisallow: /private")
        self.assertFalse(robots_allowed(rules, "/"))
        self.assertTrue(robots_allowed(rules, "/advertise"))
        self.assertFalse(robots_allowed(rules, "/private"))

    def test_same_origin_rejects_external_and_http_redirects(self):
        origin = "https://example.com"
        self.assertTrue(same_origin_url("https://example.com/advertise", origin))
        self.assertFalse(same_origin_url("https://evil.example/advertise", origin))
        self.assertFalse(same_origin_url("http://example.com/advertise", origin))

    def test_ai_result_sanitizer_removes_monetary_values_from_all_text_fields(self):
        payload = {
            "publisher_name": "Example Publisher",
            "publisher_type": "Magazine",
            "advertising_products": ["Sponsored newsletter", "Sponsored post for €250"],
            "audience": ["Technology readers", "500 USD monthly budget"],
            "countries": ["Germany"],
            "languages": ["English"],
            "official_advertising_urls": ["https://example.com/advertise"],
            "evidence_quotes": ["Advertise with us", "Rate is €250 per placement"],
            "confidence": 0.9
        }
        clean = sanitize_extracted_text_fields(payload)
        self.assertEqual(clean["advertising_products"], ["Sponsored newsletter"])
        self.assertEqual(clean["audience"], ["Technology readers"])
        self.assertEqual(clean["evidence_quotes"], ["Advertise with us"])
        self.assertEqual(clean["publisher_name"], "Example Publisher")
        self.assertTrue(contains_monetary_data("€250 per placement"))
        self.assertFalse(contains_monetary_data("Advertise with us"))

    def test_numeric_ad_rates_without_currency_symbols_are_rejected(self):
        for value in ("CPM 5", "CPC: 0.25", "5 per 1,000 impressions"):
            with self.subTest(value=value):
                self.assertTrue(contains_monetary_data(value), value)

    def test_extraction_schema_has_no_monetary_fields(self):
        schema = extraction_schema()
        self.assertNotIn("pricing", schema["properties"])
        self.assertNotIn("budget", schema["properties"])
        self.assertNotIn("currency", schema["properties"])
        self.assertFalse(schema.get("additionalProperties", True))

    def test_evidence_requires_exact_nontrivial_quote(self):
        text = "Our magazine offers sponsored newsletters for industry advertisers."
        self.assertTrue(evidence_is_present("sponsored newsletters for industry advertisers", text))
        self.assertFalse(evidence_is_present("we offer ads", text))


if __name__ == "__main__":
    unittest.main()
