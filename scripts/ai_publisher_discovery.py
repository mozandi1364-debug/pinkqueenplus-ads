#!/usr/bin/env python3
"""Resumable, read-only publisher ad-product research. Python stdlib baseline; optional local Ollama."""
from __future__ import annotations
import argparse, csv, email.utils, hashlib, json, os, re, sqlite3, time, urllib.error, urllib.parse, urllib.request
from html.parser import HTMLParser
from pathlib import Path
from urllib.robotparser import RobotFileParser
from urllib.request import HTTPRedirectHandler

AGENT = "PinkQueenPlusResearchBot"
PATHS = ("/", "/advertise", "/advertise-with-us", "/advertise-mediakit", "/advertising", "/media-kit", "/media-pack", "/mediadaten", "/sponsor", "/about")
DISCOVERED_AD_LINK_LIMIT = 4
AD_RE = re.compile(r"advertis|media.?kit|sponsor|rate.?card|partner with us|advertising opportunities", re.I)
AD_PAGE_RE = re.compile(r"(?:^|/)(?:advertis(?:e|ing)(?:[-_][a-z]+)*|media[-_]?kit|mediakit|media[-_]?pack|mediadaten|sponsorships?)(?:/|$)", re.I)
NEGATIVE_AD_RE = re.compile(
    r"\b(?:do not|does not|don't|doesn't|isn't|cannot|can't|no longer)\s+"
    r"(?:offer|accept|sell|provide|run|publish)\b.{0,100}"
    r"(?:advertising|advertisements?|media kit|sponsor(?:ship)?|advertise)",
    re.I,
)
NEGATIVE_AD_RE_ALT = re.compile(
    r"\b(?:no|not)\s+(?:advertising|sponsored|sponsorship|media kit|advertisement)\b",
    re.I,
)
NEGATIVE_AD_RE_AVAILABILITY = re.compile(
    r"\b(?:are|is|were|will be|has been|hasn't been)?\s*(?:not|never)\s+"
    r"(?:accepting|offering|selling|providing|running|publishing|available)\b.{0,100}"
    r"(?:advertising|advertisements?|sponsor(?:ship)?|media kit)",
    re.I,
)
NEGATIVE_AD_RE_NO_LONGER = re.compile(
    r"\b(?:no longer|currently unavailable for)\b.{0,100}"
    r"(?:advertising|advertisements?|sponsor(?:ship)?|media kit)",
    re.I,
)
EVIDENCE_RE = re.compile(
    r"advertis(?:e with us|ing opportunities|ing options|ing rates|ing solutions)|"
    r"media[ -]kits?|media[ -]packs?|rate cards?|sponsor(?:ship)? opportunities|"
    r"sponsor us|partner with us|advertise here",
    re.I,
)
EMAIL_RE = re.compile(r"\b[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}\b")
OBFUSCATED_EMAIL_RE = re.compile(r"\b[\w.+-]+\s*(?:\[\s*at\s*\]|\(\s*at\s*\))\s*[\w.-]+\.[A-Za-z]{2,}\b", re.I)
PHONE_RE = re.compile(r"(?:\+\d[\d(). -]{7,}\d|\(\d{3}\)\s*\d{3}[-.\s]\d{4}|\b\d{3}[-.\s]\d{3}[-.\s]\d{4}\b)")
def redact_contact_details(text):
    value=EMAIL_RE.sub("[contact omitted]", str(text or ""))
    value=OBFUSCATED_EMAIL_RE.sub("[contact omitted]", value)
    return PHONE_RE.sub("[contact omitted]", value)

MAX_EVIDENCE_WORDS = 25

def limit_evidence_excerpt(text):
    return " ".join(redact_contact_details(text).split()[:MAX_EVIDENCE_WORDS])

CSV_FIELDS = (
    "record_id", "stage", "domain", "source_url", "evidence_excerpt",
    "evidence_type", "discovered_at", "provenance", "robots_result",
    "crawl_status", "verification_status", "verification_reason",
    "inventory_status", "price_availability_status",
)

def is_official_ad_page_url(url):
    parsed=urllib.parse.urlsplit(url); path=parsed.path or "/"
    host=(parsed.hostname or "").lower()
    dedicated_ad_host=host.split(".")[0] in ("advertise","advertising","ads","mediakit","media-kit")
    return bool(dedicated_ad_host or AD_PAGE_RE.search(path) or path.rstrip("/").lower() in ("/sponsor","/sponsors"))

class PageParser(HTMLParser):
    def __init__(self):
        super().__init__(); self.title_parts=[]; self.in_title=False; self.text=[]; self.links=[]
        self._link=None; self._ignored=[]
    def handle_starttag(self, tag, attrs):
        if self._ignored:
            if tag in ("script","style","noscript","svg"): self._ignored.append(tag)
            return
        if tag in ("script","style","noscript","svg"):
            self._ignored.append(tag); return
        a=dict(attrs)
        if tag=="title": self.in_title=True
        if tag=="a" and a.get("href"): self._link=[a["href"], []]
    def handle_endtag(self, tag):
        if self._ignored:
            if tag==self._ignored[-1]: self._ignored.pop()
            return
        if tag=="title": self.in_title=False
        if tag=="a" and self._link:
            self.links.append((self._link[0], " ".join(self._link[1]).strip())); self._link=None
    def handle_data(self, data):
        if self._ignored: return
        s=" ".join(data.split())
        if not s: return
        if self.in_title: self.title_parts.append(s)
        self.text.append(s)
        if self._link is not None: self._link[1].append(s)

def normalize_domain(raw):
    value=(raw or "").strip()
    if not value or value.startswith("#"): return None
    if "://" not in value: value="https://"+value
    p=urllib.parse.urlsplit(value)
    try:
        host=(p.hostname or "").encode("idna").decode("ascii").lower().removeprefix("www.")
    except UnicodeError:
        return None
    if p.scheme!="https" or not host or "." not in host or len(host)>253: return None
    if any(not x or len(x)>63 or not re.fullmatch(r"[a-z0-9](?:[a-z0-9-]*[a-z0-9])?",x) for x in host.split(".")): return None
    return host

def load_seeds(path, limit):
    seen=set(); result=[]
    for line in Path(path).read_text(encoding="utf-8").splitlines():
        d=normalize_domain(line)
        if d and d not in seen:
            seen.add(d); result.append(d)
            if len(result)>=limit: break
    return result

def exact_evidence(text, terms=EVIDENCE_RE, width=220):
    for match in terms.finditer(text):
        start=max(0,match.start()-70); end=min(len(text),match.end()+width)
        quote=limit_evidence_excerpt(" ".join(text[start:end].split()))
        if (NEGATIVE_AD_RE.search(quote) or NEGATIVE_AD_RE_ALT.search(quote)
            or NEGATIVE_AD_RE_AVAILABILITY.search(quote) or NEGATIVE_AD_RE_NO_LONGER.search(quote)):
            continue
        if len(quote)>=12 and not (EMAIL_RE.search(quote) or OBFUSCATED_EMAIL_RE.search(quote) or PHONE_RE.search(quote)):
            return quote
    return ""


def discover_official_ad_links(links, base_url, domain):
    """Return bounded, same-site HTTPS links to explicit advertising pages."""
    discovered=set()
    for href,label in links:
        if not AD_RE.search(href+" "+label):
            continue
        absolute=urllib.parse.urljoin(base_url,href)
        parsed=urllib.parse.urlsplit(absolute)
        if parsed.scheme!="https" or parsed.hostname not in (domain,"www."+domain):
            continue
        if not is_official_ad_page_url(absolute):
            continue
        clean=urllib.parse.urlunsplit(parsed._replace(fragment=""))
        discovered.add(clean)
    return sorted(discovered)


def url_visit_key(url):
    parsed=urllib.parse.urlsplit(url)
    return (parsed.netloc.lower(),parsed.path.rstrip("/") or "/",parsed.query)

def evidence_type_for(excerpt):
    text=excerpt.lower()
    if "media kit" in text or "media-kit" in text or "media pack" in text or "media-pack" in text:
        return "media_kit_or_media_pack"
    if "sponsor" in text:
        return "sponsorship_opportunity"
    if "rate card" in text or "rate-card" in text or "advertising rates" in text:
        return "advertising_rates_reference"
    return "advertising_opportunity"

def stable_id(domain, source_url, stage, excerpt=""):
    normalized_url=urllib.parse.urlunsplit(urllib.parse.urlsplit(source_url)._replace(fragment=""))
    payload="\n".join((domain,normalized_url,stage,excerpt))
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()

def make_record(domain, source_url, stage, excerpt, robots_status, crawl_status, observed_at, provenance):
    qualified=stage=="evidence_qualified_prospect"
    excerpt=limit_evidence_excerpt(excerpt) if qualified else ""
    return {
        "record_id":stable_id(domain,source_url,stage,excerpt),
        "stage":stage,
        "domain":domain,
        "source_url":source_url,
        "evidence_excerpt":excerpt if qualified else "",
        "evidence_type":evidence_type_for(excerpt) if qualified else "",
        "discovered_at":observed_at,
        "provenance":provenance,
        "robots_result":robots_status,
        "crawl_status":crawl_status,
        "verification_status":"requires_human_review" if qualified else "not_verified",
        "verification_reason":(
            "Public advertising-related page text only; publisher identity, inventory, price, and availability are unconfirmed."
            if qualified else "No qualifying advertising evidence has been verified."
        ),
        "inventory_status":"not_confirmed",
        "price_availability_status":"not_confirmed",
    }

def validate_record(row):
    required=CSV_FIELDS
    if any(key not in row for key in required):
        raise ValueError("invalid_record_schema")
    if row["stage"] not in ("domain_candidate","discovered_public_page","evidence_qualified_prospect"):
        raise ValueError("invalid_record_stage")
    if row["inventory_status"]!="not_confirmed" or row["price_availability_status"]!="not_confirmed":
        raise ValueError("inventory_and_price_must_remain_unconfirmed")
    if not isinstance(row["provenance"],dict) or not row["provenance"].get("source"):
        raise ValueError("missing_provenance")
    parsed=urllib.parse.urlsplit(row["source_url"])
    if parsed.scheme!="https" or not parsed.hostname:
        raise ValueError("source_url_must_be_https")
    source_domain=(parsed.hostname or "").lower().removeprefix("www.")
    if source_domain!=row["domain"] and source_domain!="www."+row["domain"]:
        raise ValueError("source_domain_mismatch")
    if row["stage"]=="evidence_qualified_prospect":
        if not row["evidence_excerpt"] or not row["evidence_type"]:
            raise ValueError("qualified_record_requires_evidence")
        if len(row["evidence_excerpt"].split())>MAX_EVIDENCE_WORDS:
            raise ValueError("evidence_excerpt_too_long")
        if row["robots_result"] not in ("allowed","not_found_allowed"):
            raise ValueError("qualified_record_requires_robots_permission")
        if row["crawl_status"]!="success":
            raise ValueError("qualified_record_requires_successful_crawl")
        if (EMAIL_RE.search(row["evidence_excerpt"]) or OBFUSCATED_EMAIL_RE.search(row["evidence_excerpt"])
            or PHONE_RE.search(row["evidence_excerpt"])):
            raise ValueError("contact_details_not_allowed_in_evidence")
    elif row["evidence_excerpt"] or row["evidence_type"]:
        raise ValueError("unqualified_record_cannot_claim_evidence")
    return row

def domains_in_documents(docs_dir):
    """Return normalized hosts mentioned by the repository's documented publisher batches."""
    known=set()
    if not docs_dir or not Path(docs_dir).exists():
        return known
    for path in Path(docs_dir).glob("PUBLISHER_OPPORTUNITIES_BATCH_*.md"):
        text=path.read_text(encoding="utf-8",errors="replace")
        for raw_url in re.findall(r"https?://[^\s)<>]+",text):
            url=raw_url.rstrip(".,;]")
            host=urllib.parse.urlsplit(url).hostname
            if host:
                known.add(host.lower().removeprefix("www."))
    return known

def iter_domain_file(path):
    if not path:
        return
    with Path(path).open(encoding="utf-8") as source:
        for line in source:
            domain=normalize_domain(line)
            if domain:
                yield domain

def partition_for(domain, partition_count):
    digest=hashlib.sha256(domain.encode("utf-8")).digest()
    return int.from_bytes(digest[:8],"big") % partition_count

def ollama_extract(text, url, model, endpoint):
    schema={"type":"object","properties":{
      "publisher_name":{"type":"string"},"publisher_type":{"type":"string"},
      "advertising_products":{"type":"array","items":{"type":"string"}},
      "pricing":{"type":"array","items":{"type":"string"}},
      "audience":{"type":"array","items":{"type":"string"}},
      "languages":{"type":"array","items":{"type":"string"}},
      "evidence_quotes":{"type":"array","items":{"type":"string"}}},
      "required":["publisher_name","publisher_type","advertising_products","pricing","audience","languages","evidence_quotes"]}
    prompt=("Extract only facts explicitly stated on this page. Do not infer price, audience, languages or availability. "
            "No personal names, emails or phone numbers. Evidence quotes must be exact short quotations. "
            f"URL: {url}\nPAGE TEXT:\n{text[:18000]}")
    body=json.dumps({"model":model,"stream":False,"format":schema,"options":{"temperature":0},
      "messages":[{"role":"user","content":prompt}]}).encode()
    req=urllib.request.Request(endpoint.rstrip("/")+"/api/chat",data=body,headers={"Content-Type":"application/json"})
    with urllib.request.urlopen(req,timeout=180) as res: return json.loads(res.read())["message"]["content"]

class SameHostRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        old=urllib.parse.urlsplit(req.full_url); new=urllib.parse.urlsplit(newurl)
        same_site_www = new.hostname == "www."+str(old.hostname) or old.hostname == "www."+str(new.hostname)
        if new.scheme!="https" or (new.hostname!=old.hostname and not same_site_www):
            raise ValueError("cross_origin_redirect_blocked:"+str(old.hostname)+"->"+str(new.hostname))
        return super().redirect_request(req,fp,code,msg,headers,newurl)

def fetch(url, timeout, max_bytes):
    req=urllib.request.Request(url,headers={"User-Agent":AGENT+"/0.1 (+https://mozandi1364-debug.github.io/pinkqueenplus-ads/)","Accept":"text/html,text/plain;q=0.8"})
    opener=urllib.request.build_opener(SameHostRedirect())
    with opener.open(req,timeout=timeout) as res:
        final=urllib.parse.urlsplit(res.geturl()); original=urllib.parse.urlsplit(url)
        same_site_www = final.hostname == "www."+str(original.hostname) or original.hostname == "www."+str(final.hostname)
        if final.scheme!="https" or (final.hostname!=original.hostname and not same_site_www): raise ValueError("cross_origin_redirect")
        ctype=res.headers.get("Content-Type","").lower()
        if "text/html" not in ctype and "text/plain" not in ctype: raise ValueError("non_html_content_type")
        data=res.read(max_bytes+1)
        if len(data)>max_bytes: raise ValueError("response_too_large")
        return res.status,res.geturl(),data.decode("utf-8","replace")

def fetch_with_retry(url, timeout, max_bytes, attempts=3, attempt_counter=None, pace_seconds=0):
    last=None
    for attempt in range(attempts):
        if attempt_counter is not None: attempt_counter[0]+=1
        try:
            return fetch(url,timeout,max_bytes)
        except urllib.error.HTTPError as e:
            last=e
            if e.code not in (408,425,429,500,502,503,504) or attempt==attempts-1:
                raise
            retry=e.headers.get("Retry-After")
            wait=2**attempt
            server_retry_after=False
            if retry:
                try:
                    wait=max(0.0,float(retry))
                    server_retry_after=True
                except ValueError:
                    try:
                        retry_at=email.utils.parsedate_to_datetime(retry)
                        wait=max(0.0,retry_at.timestamp()-time.time())
                        server_retry_after=True
                    except (TypeError,ValueError,OverflowError):
                        pass
            if server_retry_after and wait>300:
                raise
            time.sleep(max(wait,pace_seconds))
        except (urllib.error.URLError, TimeoutError, ConnectionError) as e:
            last=e
            if attempt==attempts-1:
                raise
            time.sleep(max(2**attempt,pace_seconds))
    raise last

def robots_for(domain, timeout, pace_seconds=0):
    url=f"https://{domain}/robots.txt"; counter=[0]
    try:
        _,final,body=fetch_with_retry(
            url,timeout,128_000,attempt_counter=counter,pace_seconds=pace_seconds
        )
        rp=RobotFileParser(); rp.set_url(final); rp.parse(body.splitlines())
        return rp,"fetched",None,counter[0]
    except urllib.error.HTTPError as e:
        if e.code==404:
            rp=RobotFileParser(); rp.parse([]); return rp,"not_found",None,counter[0]
        return None,"blocked",f"robots_http_{e.code}",counter[0]
    except Exception as e:
        return None,"blocked",str(e)[:140],counter[0]

def process(domain, args, metrics):
    started=time.monotonic()
    pages=[]; page_texts={}; errors=[]; requests=0; retries=0; robots_disallowed=0
    discovered_links=set(); attempted_urls=set()
    observed_at=time.strftime("%Y-%m-%dT%H:%M:%SZ",time.gmtime())
    provenance={"source":"user_supplied_seed","seed_file":str(Path(args.seeds).name),
                "crawler":"ai_publisher_discovery.py","method":"direct_https"}
    rp,robots_status,robots_error,robots_requests=robots_for(
        domain,args.timeout,pace_seconds=getattr(args,"delay",0)
    )
    requests+=robots_requests
    retries+=max(0,robots_requests-1)
    if rp is None:
        errors.append({"url":f"https://{domain}/robots.txt","reason":robots_error or "robots_fetch_failed"})
    for path in PATHS:
        url=f"https://{domain}{path}"
        attempted_urls.add(url_visit_key(url))
        if rp is None:
            break
        if not rp.can_fetch(AGENT,url):
            robots_disallowed+=1
            continue
        crawl_delay=rp.crawl_delay(AGENT) or 0
        request_rate=rp.request_rate(AGENT)
        rate_delay=(request_rate.seconds/request_rate.requests) if request_rate and request_rate.requests else 0
        request_delay=max(args.delay,crawl_delay,rate_delay)
        if requests>robots_requests: time.sleep(request_delay)
        attempt_counter=[0]
        try:
            status,final,html=fetch_with_retry(
                url,args.timeout,args.max_bytes,attempt_counter=attempt_counter,pace_seconds=request_delay
            )
            requests+=attempt_counter[0]
            retries+=max(0,attempt_counter[0]-1)
            parser=PageParser(); parser.feed(html)
            text=" ".join(parser.text); title=" ".join(parser.title_parts)
            adlinks=discover_official_ad_links(parser.links,final,domain)
            discovered_links.update(adlinks)
            quote=exact_evidence(text) if is_official_ad_page_url(final) else ""
            pages.append({"url":final,"title":title[:240],"ad_links":adlinks,
                          "quote":quote,"status":status})
            page_texts[final]=text
        except urllib.error.HTTPError as e:
            requests+=attempt_counter[0]
            retries+=max(0,attempt_counter[0]-1)
            if e.code not in (404,410):
                errors.append({"url":url,"reason":str(e)[:100]})
        except Exception as e:
            requests+=attempt_counter[0]
            retries+=max(0,attempt_counter[0]-1)
            errors.append({"url":url,"reason":str(e)[:100]})
    # Follow a small number of explicit advertising/media-kit links discovered on
    # public pages. This remains same-host, HTTPS-only and robots-compliant.
    if rp is not None:
        remaining=[url for url in sorted(discovered_links)
                   if url_visit_key(url) not in attempted_urls]
        for url in remaining[:DISCOVERED_AD_LINK_LIMIT]:
            attempted_urls.add(url_visit_key(url))
            if not rp.can_fetch(AGENT,url):
                robots_disallowed+=1
                continue
            crawl_delay=rp.crawl_delay(AGENT) or 0
            request_rate=rp.request_rate(AGENT)
            rate_delay=(request_rate.seconds/request_rate.requests) if request_rate and request_rate.requests else 0
            request_delay=max(args.delay,crawl_delay,rate_delay)
            if requests>robots_requests: time.sleep(request_delay)
            attempt_counter=[0]
            try:
                status,final,html=fetch_with_retry(
                    url,args.timeout,args.max_bytes,attempt_counter=attempt_counter,pace_seconds=request_delay
                )
                requests+=attempt_counter[0]
                retries+=max(0,attempt_counter[0]-1)
                parser=PageParser(); parser.feed(html)
                text=" ".join(parser.text); title=" ".join(parser.title_parts)
                quote=exact_evidence(text) if is_official_ad_page_url(final) else ""
                pages.append({"url":final,"title":title[:240],"ad_links":[],
                              "quote":quote,"status":status})
                page_texts[final]=text
            except urllib.error.HTTPError as e:
                requests+=attempt_counter[0]
                retries+=max(0,attempt_counter[0]-1)
                if e.code not in (404,410):
                    errors.append({"url":url,"reason":str(e)[:100]})
            except Exception as e:
                requests+=attempt_counter[0]
                retries+=max(0,attempt_counter[0]-1)
                errors.append({"url":url,"reason":str(e)[:100]})

    if rp is None:
        crawl_status="blocked"
        robots_result="fetch_failed"
    elif not any(p["status"] for p in pages):
        crawl_status="blocked" if robots_disallowed==len(PATHS) else "no_page"
        robots_result="disallowed" if robots_disallowed==len(PATHS) else ("not_found_allowed" if robots_status=="not_found" else "allowed")
    else:
        crawl_status="partial" if errors else "success"
        robots_result="not_found_allowed" if robots_status=="not_found" else "allowed"
    records=[]
    for page in pages:
        qualifies=bool(page["quote"])
        stage="evidence_qualified_prospect" if qualifies else "discovered_public_page"
        records.append(make_record(domain,page["url"],stage,page["quote"],robots_result,"success",observed_at,provenance))
    if not records:
        records.append(make_record(domain,f"https://{domain}/","domain_candidate","",robots_result,crawl_status,observed_at,provenance))
    evidence_count=sum(r["stage"]=="evidence_qualified_prospect" for r in records)
    result={
        "domain":domain,
        "status":("complete" if crawl_status in ("success","no_page") else crawl_status),
        "robots_status":robots_status,
        "robots_error":robots_error,
        "robots_disallowed_paths":robots_disallowed,
        "pages":pages,
        "records":[validate_record(r) for r in records],
        "errors":errors,
        "metrics":{"requests":requests,"pages":len(pages),"errors":len(errors),"retries":retries,
                   "evidence":evidence_count,"elapsed_seconds":round(time.monotonic()-started,3)},
    }
    if args.ollama_model and pages:
        extracted=[]
        for page in pages:
            try:
                source_text=page_texts[page["url"]]
                model_result=json.loads(ollama_extract(source_text,page["url"],args.ollama_model,args.ollama_url))
                quotes=[q for q in model_result.get("evidence_quotes",[]) if q and q in source_text
                        and not (EMAIL_RE.search(q) or PHONE_RE.search(q))]
                verified=lambda value: value if isinstance(value,str) and value and value in source_text and not (
                    EMAIL_RE.search(value) or PHONE_RE.search(value)
                ) else ""
                products=[verified(item) for item in model_result.get("advertising_products",[])]
                extracted.append({"page_url":page["url"],"publisher_name":verified(model_result.get("publisher_name","")),
                                  "publisher_type":verified(model_result.get("publisher_type","")),
                                  "advertising_products":[item for item in products if item],
                                  "verified_quotes":quotes})
            except Exception as e:
                errors.append({"url":page["url"],"reason":"ollama_"+type(e).__name__})
        result["local_ai_extraction"]=extracted
    return result

def sanitize_existing_records(db):
    for old_id, raw in db.execute("SELECT record_id,record_json FROM discovery_records").fetchall():
        try:
            row=json.loads(raw)
        except (TypeError, ValueError):
            continue
        if row.get("stage")!="evidence_qualified_prospect":
            continue
        old_excerpt=row.get("evidence_excerpt","")
        safe_excerpt=limit_evidence_excerpt(old_excerpt)
        if safe_excerpt==old_excerpt:
            continue
        row["evidence_excerpt"]=safe_excerpt
        new_id=stable_id(row["domain"],row["source_url"],row["stage"],safe_excerpt)
        row["record_id"]=new_id
        row["evidence_type"]=evidence_type_for(safe_excerpt)
        if new_id!=old_id:
            db.execute("DELETE FROM discovery_records WHERE record_id=?",(new_id,))
        db.execute(
            "UPDATE discovery_records SET record_id=?,record_json=? WHERE record_id=?",
            (new_id,json.dumps(row,ensure_ascii=False),old_id),
        )

def queue_init(path):
    db=sqlite3.connect(path,timeout=30)
    db.execute("PRAGMA busy_timeout=30000")
    db.execute("""CREATE TABLE IF NOT EXISTS discovery_queue (
      domain TEXT PRIMARY KEY, status TEXT NOT NULL DEFAULT 'pending',
      attempts INTEGER NOT NULL DEFAULT 0, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      last_error TEXT, partition_id INTEGER NOT NULL DEFAULT 0,
      available_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )""")
    columns={row[1] for row in db.execute("PRAGMA table_info(discovery_queue)")}
    if "partition_id" not in columns:
        db.execute("ALTER TABLE discovery_queue ADD COLUMN partition_id INTEGER NOT NULL DEFAULT 0")
    if "available_at" not in columns:
        db.execute("ALTER TABLE discovery_queue ADD COLUMN available_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP")
    db.execute("CREATE INDEX IF NOT EXISTS idx_discovery_queue_due ON discovery_queue(partition_id,status,available_at,updated_at)")
    db.execute("""CREATE TABLE IF NOT EXISTS discovery_runs (
      domain TEXT PRIMARY KEY, status TEXT NOT NULL, summary_json TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )""")
    db.execute("""CREATE TABLE IF NOT EXISTS discovery_records (
      record_id TEXT PRIMARY KEY, domain TEXT NOT NULL, stage TEXT NOT NULL,
      source_url TEXT NOT NULL, discovered_at TEXT NOT NULL, record_json TEXT NOT NULL
    )""")
    db.execute("CREATE TABLE IF NOT EXISTS known_domains (domain TEXT PRIMARY KEY, source TEXT NOT NULL)")
    db.execute("CREATE TABLE IF NOT EXISTS discovery_config (key TEXT PRIMARY KEY, value TEXT NOT NULL)")
    db.execute("CREATE INDEX IF NOT EXISTS idx_discovery_records_domain ON discovery_records(domain,stage)")
    db.execute("CREATE INDEX IF NOT EXISTS idx_discovery_records_stage ON discovery_records(stage,discovered_at)")
    sanitize_existing_records(db)
    db.execute("UPDATE discovery_queue SET status='retry',available_at=CURRENT_TIMESTAMP WHERE status='processing'")
    db.execute("""UPDATE discovery_queue SET status='blocked'
                  WHERE status='retry' AND (
                    last_error LIKE 'robots_http_%'
                    OR last_error LIKE 'cross_origin_redirect_blocked:%'
                    OR last_error='response_too_large'
                    OR last_error LIKE 'HTTP Error 403:%'
                    OR last_error LIKE '%CERTIFICATE_VERIFY_FAILED%'
                    OR last_error LIKE '%UNSAFE_LEGACY_RENEGOTIATION_DISABLED%'
                  )""")
    db.commit()
    return db

def ensure_partition_count(db, partition_count):
    if partition_count<1:
        raise ValueError("partition_count_must_be_positive")
    configured=db.execute("SELECT value FROM discovery_config WHERE key='partition_count'").fetchone()
    if configured and int(configured[0])!=partition_count:
        raise ValueError("partition_count_mismatch_with_existing_queue")
    if not configured:
        last_rowid=0
        while True:
            batch=db.execute(
                "SELECT rowid,domain FROM discovery_queue WHERE rowid>? ORDER BY rowid LIMIT 1000",
                (last_rowid,),
            ).fetchall()
            if not batch:
                break
            db.executemany(
                "UPDATE discovery_queue SET partition_id=? WHERE rowid=?",
                [(partition_for(domain,partition_count),rowid) for rowid,domain in batch],
            )
            last_rowid=batch[-1][0]
        db.execute(
            "INSERT INTO discovery_config(key,value) VALUES ('partition_count',?)",
            (str(partition_count),),
        )
    db.commit()

def queue_add(db, domains, partition_count=1):
    ensure_partition_count(db,partition_count)
    pending=[]
    for domain in domains:
        pending.append((domain,partition_for(domain,partition_count)))
        if len(pending)>=1000:
            db.executemany(
                "INSERT OR IGNORE INTO discovery_queue(domain,status,partition_id) VALUES (?, 'pending', ?)",
                pending,
            )
            db.commit()
            pending.clear()
    if pending:
        db.executemany(
            "INSERT OR IGNORE INTO discovery_queue(domain,status,partition_id) VALUES (?, 'pending', ?)",
            pending,
        )
    db.commit()

def import_known_domains(db, domains, source):
    pending=[]
    denied_domains=[]
    for domain in domains:
        pending.append((domain,source))
        if source=="policy_denylist":
            denied_domains.append(domain)
        if len(pending)>=1000:
            db.executemany("INSERT OR IGNORE INTO known_domains(domain,source) VALUES (?,?)",pending)
            db.commit()
            pending.clear()
    if pending:
        db.executemany("INSERT OR IGNORE INTO known_domains(domain,source) VALUES (?,?)",pending)
    if source=="policy_denylist":
        if denied_domains:
            placeholders=",".join("?" for _ in denied_domains)
            db.execute(
                f"UPDATE discovery_queue SET status='excluded',available_at=CURRENT_TIMESTAMP,last_error='policy_denylist' WHERE domain IN ({placeholders})",
                denied_domains,
            )
    db.commit()

def ingest_seed_file(db, path, partition_count):
    ensure_partition_count(db,partition_count)
    counts={"seed_mentions":0,"candidate_domains":0,"duplicate_domains":0,
            "excluded_by_policy":0,"queue_conflicts":0}
    for domain in iter_domain_file(path):
        counts["seed_mentions"]+=1
        known=db.execute("SELECT source FROM known_domains WHERE domain=?",(domain,)).fetchone()
        if known:
            if known[0]=="policy_denylist":
                counts["excluded_by_policy"]+=1
            else:
                counts["duplicate_domains"]+=1
            continue
        inserted=db.execute(
            "INSERT OR IGNORE INTO discovery_queue(domain,status,partition_id) VALUES (?, 'pending', ?)",
            (domain,partition_for(domain,partition_count)),
        ).rowcount
        if inserted:
            counts["candidate_domains"]+=1
        else:
            counts["queue_conflicts"]+=1
        if counts["seed_mentions"]%1000==0:
            db.commit()
    db.commit()
    return counts

def queue_take(db, limit, partition_index=0, max_attempts=5, excluded_domains=()):
    db.execute("BEGIN IMMEDIATE")
    sql="""SELECT domain FROM discovery_queue
           WHERE status IN ('pending','retry') AND partition_id=?
             AND attempts<? AND available_at<=CURRENT_TIMESTAMP"""
    params=[partition_index,max_attempts]
    if excluded_domains:
        sql+=" AND domain NOT IN ("+",".join("?" for _ in excluded_domains)+")"
        params.extend(excluded_domains)
    sql+=" ORDER BY CASE status WHEN 'retry' THEN 0 ELSE 1 END,updated_at,domain LIMIT ?"
    params.append(limit)
    rows=db.execute(sql,params).fetchall()
    for (domain,) in rows:
        db.execute("UPDATE discovery_queue SET status='processing',attempts=attempts+1,updated_at=CURRENT_TIMESTAMP WHERE domain=?",(domain,))
    db.commit()
    return [r[0] for r in rows]

def queue_finish(db, domain, result, retry_base_seconds=30, max_attempts=5):
    status=result["status"]
    robots_disallowed=result.get("robots_disallowed_paths",0)
    terminal_by_robots=robots_disallowed>0 and result.get("status")=="blocked"
    state="done" if status=="complete" or terminal_by_robots else "retry"
    error=(result.get("robots_error") or (result.get("errors") or [{}])[0].get("reason")) if state in ("retry","blocked") else None
    permanent_error=bool(error) and (
        str(error).startswith(("robots_http_","cross_origin_redirect_blocked:"))
        or str(error)=="response_too_large"
        or str(error).startswith("HTTP Error 403:")
        or "CERTIFICATE_VERIFY_FAILED" in str(error)
        or "UNSAFE_LEGACY_RENEGOTIATION_DISABLED" in str(error)
    )
    if state=="retry" and permanent_error:
        state="blocked"
    db.execute("BEGIN IMMEDIATE")
    attempt=db.execute("SELECT attempts FROM discovery_queue WHERE domain=?",(domain,)).fetchone()[0]
    if state=="retry" and attempt>=max_attempts:
        state="failed"
    delay=min(3600,retry_base_seconds*(2**max(0,attempt-1))) if state=="retry" else 0
    db.execute(
        """UPDATE discovery_queue SET status=?,last_error=?,available_at=datetime('now',?),updated_at=CURRENT_TIMESTAMP
           WHERE domain=?""",
        (state,error,f"+{delay} seconds",domain),
    )
    db.execute(
        "INSERT OR REPLACE INTO discovery_runs(domain,status,summary_json,updated_at) VALUES (?,?,?,CURRENT_TIMESTAMP)",
        (domain,result["status"],json.dumps(result,ensure_ascii=False)),
    )
    for record in result["records"]:
        db.execute(
            """INSERT INTO discovery_records(record_id,domain,stage,source_url,discovered_at,record_json)
               VALUES (?,?,?,?,?,?)
               ON CONFLICT(record_id) DO UPDATE SET discovered_at=excluded.discovered_at,record_json=excluded.record_json""",
            (record["record_id"],domain,record["stage"],record["source_url"],record["discovered_at"],
             json.dumps(record,ensure_ascii=False)),
        )
    db.commit()

def export_artifacts(db, jsonl_path, csv_path):
    jsonl_target=Path(jsonl_path)
    jsonl_target.parent.mkdir(parents=True,exist_ok=True)
    tmp_path=jsonl_target.with_suffix(jsonl_target.suffix+".tmp")
    count=0
    with tmp_path.open("w",encoding="utf-8") as out:
        for (record_json,) in db.execute("SELECT record_json FROM discovery_records ORDER BY domain,source_url,record_id"):
            row=json.loads(record_json)
            out.write(json.dumps(row,ensure_ascii=False,sort_keys=True)+"\n")
            count+=1
    os.replace(tmp_path,jsonl_target)
    csv_target=Path(csv_path)
    csv_target.parent.mkdir(parents=True,exist_ok=True)
    tmp_csv=csv_target.with_suffix(csv_target.suffix+".tmp")
    with tmp_csv.open("w",newline="",encoding="utf-8") as out:
        writer=csv.DictWriter(out,fieldnames=CSV_FIELDS,lineterminator="\n")
        writer.writeheader()
        for (record_json,) in db.execute("SELECT record_json FROM discovery_records ORDER BY domain,source_url,record_id"):
            row=json.loads(record_json)
            writer.writerow({**row,"provenance":json.dumps(row["provenance"],ensure_ascii=False,sort_keys=True)})
    os.replace(tmp_csv,csv_target)
    return count

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("seeds"); p.add_argument("--output",default="publisher-discovery.jsonl")
    p.add_argument("--csv",default="publisher-discovery.csv"); p.add_argument("--queue-db",default="publisher-discovery.sqlite3")
    p.add_argument("--max-domains",type=int,default=10)
    p.add_argument("--delay",type=float,default=1.5); p.add_argument("--timeout",type=int,default=12)
    p.add_argument("--max-bytes",type=int,default=750000); p.add_argument("--ollama-model",default="")
    p.add_argument("--ollama-url",default="http://127.0.0.1:11434")
    p.add_argument("--existing-docs-dir",default="docs",help="Deduplicate against documented publisher batch source URLs.")
    p.add_argument("--existing-domains",default="",help="Optional read-only D1 export: one domain or HTTPS URL per line.")
    p.add_argument("--deny-domains",default="",help="Optional operator-maintained terms/robots exclusion list.")
    p.add_argument("--partition-count",type=int,default=1)
    p.add_argument("--partition-index",type=int,default=0)
    p.add_argument("--max-attempts",type=int,default=5)
    p.add_argument("--retry-base-seconds",type=int,default=30)
    args=p.parse_args()
    if (args.max_domains<1 or args.max_domains>200 or args.delay<0 or args.timeout<1 or args.timeout>60
        or args.max_bytes<1 or args.max_bytes>5_000_000 or args.partition_count<1
        or not 0<=args.partition_index<args.partition_count or args.max_attempts<1 or args.retry_base_seconds<0):
        p.error("invalid limits (1-200 domains, 1-60 second timeout, 1-5000000 response bytes)")
    Path(args.output).parent.mkdir(parents=True,exist_ok=True); Path(args.csv).parent.mkdir(parents=True,exist_ok=True); Path(args.queue_db).parent.mkdir(parents=True,exist_ok=True)
    db=queue_init(args.queue_db)
    import_known_domains(db,domains_in_documents(args.existing_docs_dir),"repository_batch")
    import_known_domains(db,iter_domain_file(args.existing_domains),"read_only_d1_export")
    import_known_domains(db,iter_domain_file(args.deny_domains),"policy_denylist")
    seed_counts=ingest_seed_file(db,args.seeds,args.partition_count)
    totals={**seed_counts,"already_completed":db.execute(
                "SELECT COUNT(*) FROM discovery_queue WHERE status='done' AND partition_id=?",
                (args.partition_index,),
            ).fetchone()[0],
            "queued_domains_total":db.execute(
                "SELECT COUNT(*) FROM discovery_queue WHERE partition_id=?",
                (args.partition_index,),
            ).fetchone()[0],
            "processed":0,
            "requests":0,"pages":0,"errors":0,"retries":0,"qualified_records":0,"elapsed_seconds":0.0,
            "partition_count":args.partition_count,"partition_index":args.partition_index}
    processed_domains=set()
    for _ in range(args.max_domains):
        todo=queue_take(db,1,args.partition_index,args.max_attempts,processed_domains)
        if not todo:
            break
        domain=todo[0]
        processed_domains.add(domain)
        row=process(domain,args,totals)
        queue_finish(db,domain,row,args.retry_base_seconds,args.max_attempts)
        totals["processed"]+=1
        for key in ("requests","pages","errors","retries"): totals[key]+=row["metrics"][key]
        totals["qualified_records"]+=row["metrics"]["evidence"]
        totals["elapsed_seconds"]+=row["metrics"]["elapsed_seconds"]
    totals["artifact_records"]=export_artifacts(db,args.output,args.csv)
    totals["qualified_records_total"]=db.execute(
        "SELECT COUNT(*) FROM discovery_records WHERE stage='evidence_qualified_prospect'"
    ).fetchone()[0]
    totals["discovered_page_records_total"]=db.execute(
        "SELECT COUNT(*) FROM discovery_records WHERE stage='discovered_public_page'"
    ).fetchone()[0]
    totals["candidate_records_total"]=db.execute(
        "SELECT COUNT(*) FROM discovery_records WHERE stage='domain_candidate'"
    ).fetchone()[0]
    totals["rejected_domains_total"]=db.execute(
        "SELECT COUNT(*) FROM discovery_runs WHERE status='complete' AND NOT EXISTS "
        "(SELECT 1 FROM discovery_records r WHERE r.domain=discovery_runs.domain AND r.stage='evidence_qualified_prospect')"
    ).fetchone()[0]
    totals["partial_domains_total"]=db.execute("SELECT COUNT(*) FROM discovery_runs WHERE status IN ('partial','blocked')").fetchone()[0]
    totals["unique_completed_total"]=db.execute("SELECT COUNT(*) FROM discovery_queue WHERE status='done'").fetchone()[0]
    totals["retryable_domains_remaining"]=db.execute("SELECT COUNT(*) FROM discovery_queue WHERE status='retry'").fetchone()[0]
    totals["failed_domains_total"]=db.execute("SELECT COUNT(*) FROM discovery_queue WHERE status='failed'").fetchone()[0]
    totals["queued_remaining"]=db.execute("SELECT COUNT(*) FROM discovery_queue WHERE status='pending'").fetchone()[0]
    totals["error_rate"]=round(totals["errors"]/max(1,totals["requests"]),4)
    totals["retry_rate"]=round(totals["retries"]/max(1,totals["requests"]),4)
    totals["evidence_completeness_pct"]=100.0 if totals["qualified_records_total"] else None
    totals["jsonl_bytes"]=Path(args.output).stat().st_size
    totals["csv_bytes"]=Path(args.csv).stat().st_size
    totals["pilot_artifact_jsonl_linear_bytes_at_10m"]=(
        int(totals["jsonl_bytes"]/totals["artifact_records"]*10_000_000)
        if totals["artifact_records"] else None
    )
    db.close()
    totals["sqlite_bytes"]=Path(args.queue_db).stat().st_size
    totals["requests_per_second"]=round(totals["requests"]/max(0.001,totals["elapsed_seconds"]),3)
    totals["records_per_second"]=round(totals["qualified_records"]/max(0.001,totals["elapsed_seconds"]),3)
    print(json.dumps(totals,indent=2))
if __name__=="__main__": main()
