import json, tempfile, unittest
from unittest.mock import patch
from urllib.error import URLError
from pathlib import Path
from scripts.ai_publisher_discovery import normalize_domain, load_seeds, exact_evidence, load_done, PageParser, validate_record, SameHostRedirect, queue_init, queue_add, queue_take, queue_finish, fetch_with_retry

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
        p=PageParser(); p.feed("<title>Example Journal</title><script>window.advertising = true;</script><style>.advertise { color:red }</style><a href='/advertise'>Advertise with us</a>")
        self.assertIn("Example Journal"," ".join(p.title_parts))
        self.assertEqual(p.links[0][0],"/advertise")
        self.assertNotIn("window.advertising"," ".join(p.text))
        self.assertNotIn(".advertise"," ".join(p.text))
    def test_inventory_cannot_be_promoted_by_crawler(self):
        row={"domain":"example.com","status":"prospect","robots_status":"fetched","source_urls":[],
             "offer_status":"not_verified","inventory_status":"not_confirmed","metrics":{}}
        self.assertIs(validate_record(row),row)
        row["inventory_status"]="confirmed"
        with self.assertRaises(ValueError): validate_record(row)
    def test_cross_host_redirect_is_rejected(self):
        import urllib.request
        handler=SameHostRedirect()
        req=urllib.request.Request("https://example.com/start")
        with self.assertRaises(ValueError):
            handler.redirect_request(req,None,302,"Found",{},"https://other.example/path")
    def test_root_to_www_canonical_redirect_is_allowed(self):
        import urllib.request
        handler=SameHostRedirect()
        req=urllib.request.Request("https://example.com/robots.txt")
        redirected=handler.redirect_request(req,None,301,"Moved",{},"https://www.example.com/robots.txt")
        self.assertEqual(redirected.full_url,"https://www.example.com/robots.txt")
    def test_resume_reads_completed_domains(self):
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)/"out.jsonl"; p.write_text(json.dumps({"domain":"example.com","status":"prospect"})+"\n")
            self.assertEqual(load_done(p),{"example.com"})
            with p.open("a") as f: f.write(json.dumps({"domain":"retry.example","status":"blocked"})+"\n")
            self.assertEqual(load_done(p),{"example.com"})
    def test_retry_metrics_count_each_http_attempt(self):
        counter=[0]
        with patch("scripts.ai_publisher_discovery.fetch",side_effect=[URLError("temporary"),(200,"https://example.com/","ok")]), patch("scripts.ai_publisher_discovery.time.sleep"):
            result=fetch_with_retry("https://example.com/",2,1024,attempt_counter=counter)
        self.assertEqual(result,(200,"https://example.com/","ok"))
        self.assertEqual(counter,[2])
    def test_sqlite_queue_persists_and_retries_blocked_domains(self):
        with tempfile.TemporaryDirectory() as d:
            db=queue_init(str(Path(d)/"queue.sqlite3"))
            queue_add(db,["a.example","b.example"])
            batch=queue_take(db,1)
            self.assertEqual(len(batch),1)
            queue_finish(db,batch[0],"blocked","robots unavailable")
            retry=queue_take(db,1)
            self.assertEqual(retry,batch)
            queue_finish(db,retry[0],"prospect")
            self.assertEqual(db.execute("SELECT status FROM discovery_queue WHERE domain=?",(retry[0],)).fetchone()[0],"done")
            db.close()
if __name__=="__main__": unittest.main()
