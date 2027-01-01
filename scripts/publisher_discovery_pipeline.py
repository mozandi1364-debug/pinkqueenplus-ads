#!/usr/bin/env python3
"""Resumable, read-only publisher advertising research with local Ollama inference."""
from __future__ import annotations
import argparse, csv, hashlib, ipaddress, json, os, re, socket, sqlite3, sys, time
import http.client
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urljoin, urlparse, urldefrag
import requests
import jsonschema
from requests.exceptions import RequestException
try:
    from scripts.monetary_safety import contains_monetary_data
except ModuleNotFoundError as exc:
    if exc.name != "scripts":
        raise
    from monetary_safety import contains_monetary_data
from urllib.robotparser import RobotFileParser
try:
    from scripts.safe_publisher_transport import PinnedHTTPSClient, TransportDenied, resolve_public_addresses
except ModuleNotFoundError as exc:
    # Direct script execution places scripts/ on sys.path, not the repository root.
    if exc.name != "scripts":
        raise
    from safe_publisher_transport import PinnedHTTPSClient, TransportDenied, resolve_public_addresses

BOT = "PinkQueenPlusResearchBot"
USER_AGENT = BOT + "/1.0 (+https://github.com/mozandi1364-debug/pinkqueenplus-ads)"
PATHS = ("/advertise", "/advertising", "/media-kit", "/mediakit", "/sponsor", "/partnerships", "/")
TERMS = re.compile(r"advertis|media.?kit|sponsor|rate.?card|partnership|newsletter|podcast|digital.?edition", re.I)
FIELDS = {"publisher_name", "publisher_type", "advertising_product", "audience", "country", "language", "format"}

def utcnow():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")

def normalize_domain(value):
    value = (value or "").strip().lower()
    if not value or value.startswith("#"): return None
    if "://" not in value: value = "https://" + value
    p = urlparse(value)
    host = (p.hostname or "").rstrip(".")
    if p.scheme != "https" or not host or "." not in host or p.username or p.password: return None
    if not re.fullmatch(r"[a-z0-9.-]+", host) or ".." in host: return None
    if any(not part or len(part) > 63 or part.startswith("-") or part.endswith("-") for part in host.split(".")): return None
    return host.removeprefix("www.")

def public_host(host, timeout=8):
    try:
        resolve_public_addresses(host, timeout)
        return True
    except TransportDenied:
        return False

def same_origin(url, origin):
    try:
        a, b = urlparse(url), urlparse(origin)
        host_match = a.hostname == b.hostname or a.hostname == "www." + (b.hostname or "") or b.hostname == "www." + (a.hostname or "")
        return a.scheme == "https" and host_match and a.port in (None, 443) and not a.username and not a.password
    except ValueError:
        return False

class PageParser(HTMLParser):
    def __init__(self):
        super().__init__(); self.parts=[]; self.links=[]; self._skip=0; self._anchor=None
    def handle_starttag(self, tag, attrs):
        attrs=dict(attrs)
        if tag in ("script","style","noscript","svg"): self._skip += 1
        if tag == "a": self._anchor={"href":attrs.get("href",""),"text":""}
    def handle_endtag(self, tag):
        if tag in ("script","style","noscript","svg") and self._skip: self._skip -= 1
        if tag == "a" and self._anchor:
            self.links.append(self._anchor); self._anchor=None
    def handle_data(self, data):
        if not self._skip:
            clean=" ".join(data.split())
            if clean:
                self.parts.append(clean)
                if self._anchor: self._anchor["text"] += " " + clean

def parse_html(html, page_url, origin):
    parser=PageParser(); parser.feed(html)
    text=" ".join(parser.parts)[:100000]
    links=[]
    for item in parser.links:
        raw=(item.get("href") or "").strip()
        if not raw: continue
        url=urldefrag(urljoin(page_url,raw)).url
        label=(item.get("text") or "").strip()
        if same_origin(url,origin) and TERMS.search(label+" "+url): links.append(url)
    return text, sorted(set(links))

def evidence_present(quote, source):
    q=" ".join(str(quote or "").split()).strip()
    s=" ".join((source or "").split())
    return len(q)>=12 and q.casefold() in s.casefold()

def official_ad_urls(page_url, links, origin):
    urls={u for u in links if same_origin(u,origin) and TERMS.search(urlparse(u).path)}
    if same_origin(page_url,origin) and TERMS.search(urlparse(page_url).path):
        urls.add(urldefrag(page_url).url)
    return sorted(urls)



def deterministic_extract(page_text, page_url, links, origin):
    """Return a review-only candidate from explicit page wording and official same-origin links."""
    ad_urls = official_ad_urls(page_url, links, origin)
    if not ad_urls:
        return None
    normalized = " ".join((page_text or "").split())
    patterns = (
        re.compile(r"\badvertis(?:e|ing)\s+with\s+us\b", re.I),
        re.compile(r"\b(?:sponsored|sponsorship)\s+(?:newsletter|podcast|content|article|video|post|edition)s?\b", re.I),
        re.compile(r"\b(?:newsletter|podcast|magazine|publication)\s+sponsorships?\b", re.I),
        re.compile(r"\b(?:advertising|sponsorship)\s+(?:opportunities|options|solutions|packages)\b", re.I),
    )
    quotes = []
    for pattern in patterns:
        for match in pattern.finditer(normalized):
            quote = match.group(0).strip()
            if evidence_present(quote, normalized) and quote.casefold() not in {q.casefold() for q in quotes}:
                quotes.append(quote)
    if not quotes:
        return None
    facts = [
        {"field": "advertising_product", "value": quote, "evidence_quote": quote}
        for quote in quotes[:5]
    ]
    return {
        "status": "prospect_needs_human_review",
        "advertising_url": ad_urls[0],
        "evidence_quotes": quotes[:5],
        "facts": facts,
    }


def init_db(path):
    path.parent.mkdir(parents=True,exist_ok=True)
    db=sqlite3.connect(path)
    db.row_factory=sqlite3.Row
    db.execute("PRAGMA journal_mode=WAL")
    db.executescript("""
    CREATE TABLE IF NOT EXISTS jobs(
      domain TEXT PRIMARY KEY, status TEXT NOT NULL DEFAULT 'pending',
      attempts INTEGER NOT NULL DEFAULT 0, next_attempt REAL NOT NULL DEFAULT 0,
      last_error TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS results(
      id INTEGER PRIMARY KEY, domain TEXT NOT NULL, source_url TEXT NOT NULL,
      advertising_url TEXT NOT NULL, status TEXT NOT NULL, observed_at TEXT NOT NULL,
      publisher_name TEXT, publisher_type TEXT, facts_json TEXT NOT NULL,
      evidence_json TEXT NOT NULL, content_sha256 TEXT NOT NULL,
      UNIQUE(domain, advertising_url, content_sha256));
    CREATE TABLE IF NOT EXISTS metrics(key TEXT PRIMARY KEY, value INTEGER NOT NULL);
    """)
    db.execute("UPDATE jobs SET status='pending', updated_at=? WHERE status='processing'",(utcnow(),))
    db.commit(); return db

def ingest(db, seed_file):
    added=duplicates=invalid=0
    with open(seed_file,encoding="utf-8-sig") as f:
        first=f.readline(); f.seek(0)
        if seed_file.suffix.lower()==".csv":
            rows=csv.DictReader(f)
            values=[]
            for row in rows:
                values.append(row.get("domain") or row.get("url") or next(iter(row.values()),""))
        else: values=[line.strip() for line in f]
    for value in values:
        domain=normalize_domain(value)
        if not domain: invalid+=1; continue
        cur=db.execute("INSERT OR IGNORE INTO jobs(domain,status,created_at,updated_at) VALUES(?,'pending',?,?)",(domain,utcnow(),utcnow()))
        if cur.rowcount: added+=1
        else: duplicates+=1
    db.commit()
    return {"seeds_added":added,"duplicate_seeds":duplicates,"invalid_seeds":invalid}

def safe_get(session, url, origin, timeout, max_bytes=1500000):
    # All public-page requests use connection-time DNS pinning; URL-only checks are insufficient.
    client = PinnedHTTPSClient(timeout=timeout, max_bytes=max_bytes)
    try:
        result = client.fetch(
            url,
            expected_content_types=["text/html", "application/xhtml+xml"],
        )
        if result["status"] == 404:
            return None, "not_found"
        if result["status"] != 200:
            return None, "http_" + str(result["status"])
        return (result["url"], result["body"].decode("utf-8", "replace")), None
    except TransportDenied as exc:
        return None, exc.reason
    except (OSError, TimeoutError, http.client.HTTPException) as exc:
        return None, type(exc).__name__

def robots_for(session, origin, timeout):
    # Missing, denied, malformed, oversized, or non-text robots.txt is a hard stop.
    client = PinnedHTTPSClient(timeout=timeout, max_bytes=64 * 1024)
    try:
        policy = client.fetch_robots(origin)
        return policy["parser"], "fetched", None
    except TransportDenied as exc:
        return None, "unavailable", exc.reason

def normalize_confidence(payload):
    if isinstance(payload,dict):
        score=payload.get("confidence")
        if isinstance(score,(int,float)) and 1 < score <= 100:
            payload["confidence"]=score/100
    return payload

def ollama_extract(text, page_url, model, ollama_url, timeout):
    schema={"type":"object","properties":{
      "facts":{"type":"array","items":{"type":"object","properties":{
        "field":{"type":"string","enum":sorted(FIELDS)},"value":{"type":"string"},
        "evidence_quote":{"type":"string"}},"required":["field","value","evidence_quote"]}},
      "confidence":{"type":"number","minimum":0,"maximum":1}},
      "required":["facts","confidence"]}
    prompt=("Extract only facts explicitly stated on this public publisher page. Do not infer price, audience, "
      "geography, language, formats, availability or inventory. Return a facts array; every fact must have "
      "an exact verbatim evidence_quote from the page. Omit unsupported facts. Do not output people, emails "
      "or phone numbers. Page URL: "+page_url+"\nPAGE TEXT:\n"+text[:24000])
    response=requests.post(ollama_url.rstrip("/")+"/api/chat",json={
      "model":model,"stream":False,"format":schema,
      "messages":[{"role":"user","content":prompt}],"options":{"temperature":0}},
      timeout=timeout)
    response.raise_for_status()
    payload=response.json()
    return normalize_confidence(json.loads(payload["message"]["content"]))

def validate_extraction(obj, source_text):
    schema={"type":"object","properties":{
      "facts":{"type":"array","items":{"type":"object","properties":{
        "field":{"type":"string","enum":sorted(FIELDS)},"value":{"type":"string"},
        "evidence_quote":{"type":"string"}},
        "required":["field","value","evidence_quote"],"additionalProperties":False}},
      "confidence":{"type":"number","minimum":0,"maximum":1}},
      "required":["facts","confidence"],"additionalProperties":False}
    jsonschema.validate(instance=obj,schema=schema)
    accepted=[]; rejected=0
    for fact in obj["facts"]:
        quote=fact["evidence_quote"]
        value=fact["value"].strip()
        if evidence_present(quote,source_text) and value and evidence_present(value,quote) and not contains_monetary_data(value) and not contains_monetary_data(quote):
            accepted.append({"field":fact["field"],"value":value,"evidence_quote":" ".join(quote.split())})
        else: rejected+=1
    return accepted,rejected
def process_domain(db, domain, args, counters):
    domain_page_errors=counters["page_errors"]
    origin="https://"+domain
    if not public_host(domain, args.timeout): raise RuntimeError("dns_not_public_or_unresolved")
    session=requests.Session(); session.trust_env=False
    session.headers.update({"User-Agent":USER_AGENT,"Accept":"text/html,application/xhtml+xml"})
    robots,status,reason=robots_for(session,origin,args.timeout)
    counters["http_requests"]+=1
    if robots is None: raise RuntimeError("robots_"+status+":"+str(reason))
    counters["robots_"+status]+=1
    host_delay=max(args.delay,robots.crawl_delay(BOT) or 0)
    pages=[]
    eligible_paths=[]
    for path in PATHS:
        if robots.can_fetch(BOT,origin+path): eligible_paths.append(path)
        else: counters["robots_disallowed"]+=1
    for path in eligible_paths:
        if len(pages)>=args.max_pages_per_domain: break
        url=origin+path
        time.sleep(host_delay)
        data,err=safe_get(session,url,origin,args.timeout)
        counters["http_requests"]+=1
        if err:
            if err=="not_found":
                counters["page_not_found"]+=1
            else:
                counters["page_errors"]+=1
                reasons=counters["page_error_reasons"]
                reasons[err]=reasons.get(err,0)+1
            continue
        final,html=data
        page_text,links=parse_html(html,final,origin)
        if page_text and not contains_monetary_data(final):
            pages.append((final,page_text,links,hashlib.sha256(page_text.encode()).hexdigest()))
        counters["pages_fetched"]+=1
    if not pages and counters["page_errors"]>domain_page_errors:
        raise RuntimeError("publisher_pages_unreachable")
    candidate_count=0
    for page_url,page_text,links,digest in pages:
        if not TERMS.search(page_text) and not links: continue
        verified_urls=[url for url in official_ad_urls(page_url,links,origin) if not contains_monetary_data(url)]
        if not args.use_local_ai:
            extracted=deterministic_extract(page_text,page_url,links,origin)
            if not extracted:
                continue
            facts=extracted["facts"]
        else:
            try:
                extracted=ollama_extract(page_text,page_url,args.model,args.ollama_url,args.ollama_timeout)
            except Exception as exc:
                counters["ai_errors"]+=1
                raise RuntimeError("ollama_error:"+type(exc).__name__) from exc
            facts,rejected=validate_extraction(extracted,page_text)
            counters["invalid_or_unsupported_facts"]+=rejected
        if not verified_urls or not any(f["field"] in ("advertising_product","format") for f in facts):
            continue
        for ad_url in verified_urls:
            before=db.total_changes
            db.execute("""INSERT OR IGNORE INTO results
              (domain,source_url,advertising_url,status,observed_at,publisher_name,publisher_type,
               facts_json,evidence_json,content_sha256)
              VALUES(?,?,?,'prospect_needs_human_review',?,?,?,?,?,?)""",
              (domain,page_url,ad_url,utcnow(),
               next((f["value"] for f in facts if f["field"]=="publisher_name"),None),
               next((f["value"] for f in facts if f["field"]=="publisher_type"),None),
               json.dumps(facts,ensure_ascii=False),
               json.dumps([f["evidence_quote"] for f in facts],ensure_ascii=False),digest))
            if db.total_changes==before:
                counters["duplicate_records"]+=1
            else:
                candidate_count+=1
                counters["evidence_quotes"]+=len(facts)
    db.commit()
    counters["prospects_added"]+=candidate_count
    session.close()
def export_results(db, jsonl_path, csv_path):
    jsonl_path.parent.mkdir(parents=True,exist_ok=True)
    csv_path.parent.mkdir(parents=True,exist_ok=True)
    rows=db.execute("SELECT * FROM results ORDER BY id").fetchall()
    with open(jsonl_path,"w",encoding="utf-8") as f:
        for row in rows: f.write(json.dumps(dict(row),ensure_ascii=False)+"\n")
    with open(csv_path,"w",encoding="utf-8",newline="") as f:
        fields=["domain","source_url","advertising_url","status","observed_at","publisher_name","publisher_type","facts_json","evidence_json","content_sha256"]
        writer=csv.DictWriter(f,fieldnames=fields); writer.writeheader()
        for row in rows: writer.writerow({k:row[k] for k in fields})

def build_parser():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("seeds",type=Path); p.add_argument("--db",type=Path,default=Path("publisher-discovery.sqlite3"))
    p.add_argument("--jsonl",type=Path,default=Path("publisher-prospects.jsonl")); p.add_argument("--csv",type=Path,default=Path("publisher-prospects.csv"))
    p.add_argument("--limit",type=int,default=10); p.add_argument("--delay",type=float,default=1.0); p.add_argument("--timeout",type=int,default=20)
    p.add_argument("--max-pages-per-domain",type=int,default=len(PATHS)); p.add_argument("--ollama-timeout",type=int,default=120)
    p.add_argument("--max-retries",type=int,default=2); p.add_argument("--model",default="qwen2.5:3b")
    p.add_argument("--ollama-url",default="http://127.0.0.1:11434"); p.add_argument("--use-local-ai",action="store_true",help="opt in to local Ollama extraction; deterministic extraction is the default")
    return p


def main(argv=None):
    p=build_parser()
    args=p.parse_args(argv)
    if args.limit<1 or args.max_pages_per_domain<1 or args.delay<0 or args.max_retries<0 or args.timeout<1 or args.ollama_timeout<1: p.error("limit and max-pages-per-domain must be positive; delay/retries cannot be negative")
    db=init_db(args.db); ingestion=ingest(db,args.seeds)
    counters={k:0 for k in ["robots_fetched","robots_not_found","robots_disallowed","http_requests","pages_fetched","page_not_found","page_errors","ai_errors","invalid_or_unsupported_facts","duplicate_records","evidence_quotes","prospects_added"]}
    counters["page_error_reasons"]={}
    started_at=utcnow(); started=time.monotonic(); processed=failed=attempted=0
    while attempted<args.limit:
        row=db.execute("SELECT * FROM jobs WHERE status IN ('pending','retry') AND next_attempt<=? ORDER BY created_at,domain LIMIT 1",(time.time(),)).fetchone()
        if not row: break
        domain=row["domain"]; attempt=row["attempts"]+1; attempted+=1
        db.execute("UPDATE jobs SET status='processing',attempts=?,updated_at=? WHERE domain=?",(attempt,utcnow(),domain)); db.commit()
        try:
            process_domain(db,domain,args,counters)
            db.execute("UPDATE jobs SET status='done',last_error=NULL,updated_at=? WHERE domain=?",(utcnow(),domain)); processed+=1
        except Exception as exc:
            failed+=1
            retry=attempt<=args.max_retries
            db.execute("UPDATE jobs SET status=?,next_attempt=?,last_error=?,updated_at=? WHERE domain=?",
              ("retry" if retry else "failed",time.time()+min(300,2**attempt*5),str(exc)[:300],utcnow(),domain))
        db.commit()
    export_results(db,args.jsonl,args.csv)
    elapsed=max(time.monotonic()-started,0.001)
    totals={r["status"]:r["n"] for r in db.execute("SELECT status,COUNT(*) n FROM jobs GROUP BY status")}
    error_counts={r["last_error"]:r["n"] for r in db.execute("SELECT last_error,COUNT(*) n FROM jobs WHERE last_error IS NOT NULL GROUP BY last_error")}
    summary={"started_at":started_at,"elapsed_seconds":round(elapsed,2),"seed_ingestion":ingestion,
      "domains_attempted_this_run":attempted,"domains_processed_this_run":processed,"attempts_failed_this_run":failed,
      "queue_status":totals,"failure_reasons":error_counts,
      "total_unique_domains":db.execute("SELECT COUNT(*) FROM jobs").fetchone()[0],
      "total_unique_prospects":db.execute("SELECT COUNT(*) FROM results").fetchone()[0],
      "domains_per_minute":round(processed/elapsed*60,2),"metrics":counters,
      "outputs":{"database":str(args.db),"jsonl":str(args.jsonl),"csv":str(args.csv)},
      "mode":"deterministic_no_ai" if not args.use_local_ai else "local_ollama",
      "inventory_status":"prospects_only; no confirmed available inventory"}
    print(json.dumps(summary,ensure_ascii=False,indent=2)); db.close()

if __name__=="__main__":
    try: main()
    except KeyboardInterrupt: print("Interrupted; queue state is persisted. Re-run the same command to resume.",file=sys.stderr); raise SystemExit(130)
