import json, tempfile, unittest
from pathlib import Path
from scripts.ai_publisher_discovery import normalize_domain, load_seeds, exact_evidence, load_done, PageParser

class PipelineTests(unittest.TestCase):
    def test_normalize_domain(self):
        self.assertEqual(normalize_domain("HTTPS://www.example.com/path"),"example.com")
        self.assertIsNone(normalize_domain("http://example.com"))
        self.assertIsNone(normalize_domain("not a domain"))
    def test_seed_dedup_and_limit(self):
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)/"seeds.txt"; p.write_text("example.com\nwww.example.com\n#skip\nother.org\n")
            self.assertEqual(load_seeds(p,1),["example.com"])
            self.assertEqual(load_seeds(p,5),["example.com","other.org"])
    def test_evidence_is_exact_source_excerpt(self):
        text="Our team offers newsletter sponsorship and digital advertising packages."
        quote=exact_evidence(text)
        self.assertIn(quote,text)
        self.assertTrue(quote)
    def test_no_evidence_when_no_ad_terms(self):
        self.assertEqual(exact_evidence("A simple publisher home page."),"")
    def test_html_parser_captures_title_text_and_links(self):
        p=PageParser(); p.feed("<title>Example Journal</title><a href='/advertise'>Advertise with us</a>")
        self.assertIn("Example Journal"," ".join(p.title_parts))
        self.assertEqual(p.links[0][0],"/advertise")
    def test_resume_reads_completed_domains(self):
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)/"out.jsonl"; p.write_text(json.dumps({"domain":"example.com"})+"\n")
            self.assertEqual(load_done(p),{"example.com"})
if __name__=="__main__": unittest.main()
