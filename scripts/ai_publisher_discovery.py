#!/usr/bin/env python3
"""Resumable, read-only publisher ad-product research. Python stdlib baseline; optional local Ollama."""
from __future__ import annotations
import argparse, csv, hashlib, json, re, sqlite3, sys, time, urllib.error, urllib.parse, urllib.request
from html.parser import HTMLParser
from pathlib import Path
from urllib.robotparser import RobotFileParser
from urllib.request import HTTPRedirectHandler

AGENT = "PinkQueenPlusResearchBot"
PATHS = ("/", "/advertise", "/advertise-with-us", "/advertise-mediakit", "/advertising", "/media-kit", "/media-pack", "/mediadaten", "/sponsor", "/about")
AD_RE = re.compile(r"advertis|media.?kit|sponsor|rate.?card|partner with us|advertising opportunities", re.I)
AD_PAGE_RE = re.compile(r"(?:^|/)(?:advertis(?:e|ing)(?:[-_][a-z]+)*|media[-_]?kit|mediakit|media[-_]?pack|mediadaten|sponsorships?)(?:/|$)", re.I)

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
    host=(p.hostname or "").lower().removeprefix("www.")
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

def exact_evidence(text, terms=AD_RE, width=220):
    for match in terms.finditer(text):
        start=max(0,match.start()-70); end=min(len(text),match.end()+width)
        quote=" ".join(text[start:end].split())
        if len(quote)>=12: return quote[:320]
    return ""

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

def fetch_with_retry(url, timeout, max_bytes, attempts=3, attempt_counter=None):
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
            try:
                wait=min(30.0,max(1.0,float(retry))) if retry else 2**attempt
            except ValueError:
                wait=2**attempt
            time.sleep(wait)
        except (urllib.error.URLError, TimeoutError, ConnectionError) as e:
            last=e
            if attempt==attempts-1:
                raise
            time.sleep(2**attempt)
    raise last

def validate_record(row):
    required=("domain","status","robots_status","source_urls","offer_status","inventory_status","metrics")
    if any(key not in row for key in required):
        raise ValueError("invalid_record_schema")
    if row["inventory_status"] != "not_confirmed":
        raise ValueError("inventory_must_remain_unconfirmed")
    if not isinstance(row["source_urls"],list) or not isinstance(row["metrics"],dict):
        raise ValueError("invalid_record_schema")
    return row

def robots_for(domain, timeout):
    url=f"https://{domain}/robots.txt"; counter=[0]
    try:
        _,final,body=fetch_with_retry(url,timeout,128_000,attempt_counter=counter)
        rp=RobotFileParser(); rp.set_url(final); rp.parse(body.splitlines())
        return rp,"fetched",None,counter[0]
    except urllib.error.HTTPError as e:
        if e.code==404:
            rp=RobotFileParser(); rp.parse([]); return rp,"not_found",None,counter[0]
        return None,"blocked",f"robots_http_{e.code}",counter[0]
    except Exception as e:
        return None,"blocked",str(e)[:140],counter[0]

def load_done(output):
    # Retry blocked/partial domains on the next run; only terminal scans are checkpoints.
    done=set()
    if Path(output).exists():
        for line in Path(output).read_text(encoding="utf-8").splitlines():
            try:
                row=json.loads(line)
                if row.get("status") in ("prospect","no_signal"):
                    done.add(row.get("domain"))
            except Exception: continue
    return done

def write_jsonl(path, row):
    with open(path,"a",encoding="utf-8") as f: f.write(json.dumps(row,ensure_ascii=False)+"\n")

def process(domain, args, metrics):
    started=time.monotonic(); pages=[]; page_texts={}; errors=[]; evidence_count=0; requests=0
    rp,robots_status,robots_error,robots_requests=robots_for(domain,args.timeout); requests+=robots_requests
    if rp is None:
        return {"domain":domain,"status":"blocked","reason":robots_error,"robots_status":robots_status,
                "source_urls":[],"evidence":[],"offer_status":"unverified","inventory_status":"not_confirmed",
                "observed_at":time.strftime("%Y-%m-%dT%H:%M:%SZ",time.gmtime()),
                "metrics":{"requests":requests,"pages":0,"errors":1,"evidence":0,"elapsed_seconds":round(time.monotonic()-started,3)}}
    for path in PATHS:
        url=f"https://{domain}{path}"
        if not rp.can_fetch(AGENT,url): continue
        crawl_delay=rp.crawl_delay(AGENT) or 0
        request_rate=rp.request_rate(AGENT)
        rate_delay=(request_rate.seconds/request_rate.requests) if request_rate and request_rate.requests else 0
        request_delay=max(args.delay,crawl_delay,rate_delay)
        if requests>1: time.sleep(request_delay)
        try:
            attempt_counter=[0]
            status,final,html=fetch_with_retry(url,args.timeout,args.max_bytes,attempt_counter=attempt_counter); requests+=attempt_counter[0]
            parser=PageParser(); parser.feed(html)
            text=" ".join(parser.text); title=" ".join(parser.title_parts)
            adlinks=[]
            for href,label in parser.links:
                if AD_RE.search(href+" "+label):
                    absolute=urllib.parse.urljoin(final,href)
                    p=urllib.parse.urlsplit(absolute)
                    if p.scheme=="https" and p.hostname in (domain,"www."+domain): adlinks.append(absolute)
            quote=exact_evidence(text)
            if quote or adlinks:
                pages.append({"url":final,"title":title[:240],"ad_links":sorted(set(adlinks)),"quote":quote})
                page_texts[final]=text
                evidence_count += bool(quote)
        except urllib.error.HTTPError as e:
            if "attempt_counter" in locals(): requests+=attempt_counter[0]
            if e.code not in (404,410):
                errors.append({"url":url,"reason":str(e)[:100]})
        except Exception as e:
            if "attempt_counter" in locals(): requests+=attempt_counter[0]
            errors.append({"url":url,"reason":str(e)[:100]})
    source_urls=sorted({p["url"] for p in pages}|{u for p in pages for u in p["ad_links"]})
    official_ad_page_urls=sorted({u for p in pages for u in ([p["url"]]+p["ad_links"]) if is_official_ad_page_url(u)})
    row={"domain":domain,"status":"prospect" if pages else ("no_signal" if not errors else "partial"),
         "robots_status":robots_status,"source_urls":source_urls,"official_ad_page_urls":official_ad_page_urls,"pages":pages,"errors":errors,
         "offer_status":("official_ad_page_found_needs_human_verification" if official_ad_page_urls else "ad_related_text_signal_needs_human_verification") if pages else "not_verified",
         "inventory_status":"not_confirmed","pricing":[],"audience":[],"languages":[],
         "observed_at":time.strftime("%Y-%m-%dT%H:%M:%SZ",time.gmtime()),
         "metrics":{"requests":requests,"pages":len(pages),"errors":len(errors),"evidence":evidence_count,
                    "elapsed_seconds":round(time.monotonic()-started,3)}}
    if args.ollama_model and pages:
        extracted=[]
        for page in pages:
            try:
                source_text=page_texts.get(page["url"],page["quote"] or page["title"])
                result=json.loads(ollama_extract(source_text,page["url"],args.ollama_model,args.ollama_url))
                valid=[q for q in result.get("evidence_quotes",[]) if q and q in source_text]
                extracted.append({"page_url":page["url"],"publisher_name":result.get("publisher_name",""),
                  "publisher_type":result.get("publisher_type",""),"advertising_products":result.get("advertising_products",[]),
                  "pricing":result.get("pricing",[]),"audience":result.get("audience",[]),"languages":result.get("languages",[]),
                  "verified_quotes":valid})
            except Exception as e: errors.append({"url":page["url"],"reason":"ollama_"+type(e).__name__})
        row["local_ai_extraction"]=extracted
    return row

def queue_init(path):
    db=sqlite3.connect(path)
    db.execute("""CREATE TABLE IF NOT EXISTS discovery_queue (
      domain TEXT PRIMARY KEY, status TEXT NOT NULL DEFAULT 'pending',
      attempts INTEGER NOT NULL DEFAULT 0, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      last_error TEXT
    )""")
    db.execute("UPDATE discovery_queue SET status='pending' WHERE status='processing'")
    db.commit()
    return db

def queue_add(db, domains):
    db.executemany("INSERT OR IGNORE INTO discovery_queue(domain,status) VALUES (?, 'pending')",[(d,) for d in domains])
    db.commit()

def queue_take(db, limit):
    rows=db.execute("SELECT domain FROM discovery_queue WHERE status IN ('pending','retry') ORDER BY CASE status WHEN 'retry' THEN 0 ELSE 1 END,updated_at,domain LIMIT ?",(limit,)).fetchall()
    for (domain,) in rows:
        db.execute("UPDATE discovery_queue SET status='processing',attempts=attempts+1,updated_at=CURRENT_TIMESTAMP WHERE domain=?",(domain,))
    db.commit()
    return [r[0] for r in rows]

def queue_finish(db, domain, status, error=None):
    state="done" if status in ("prospect","no_signal") else "retry"
    db.execute("UPDATE discovery_queue SET status=?,last_error=?,updated_at=CURRENT_TIMESTAMP WHERE domain=?",(state,error,domain))
    db.commit()

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("seeds"); p.add_argument("--output",default="publisher-discovery.jsonl")
    p.add_argument("--csv",default="publisher-discovery.csv"); p.add_argument("--queue-db",default="publisher-discovery.sqlite3")
    p.add_argument("--max-domains",type=int,default=10)
    p.add_argument("--delay",type=float,default=1.5); p.add_argument("--timeout",type=int,default=12)
    p.add_argument("--max-bytes",type=int,default=750000); p.add_argument("--ollama-model",default="")
    p.add_argument("--ollama-url",default="http://127.0.0.1:11434")
    args=p.parse_args()
    if args.max_domains<1 or args.delay<0 or args.timeout<1: p.error("invalid limits")
    Path(args.output).parent.mkdir(parents=True,exist_ok=True); Path(args.csv).parent.mkdir(parents=True,exist_ok=True); Path(args.queue_db).parent.mkdir(parents=True,exist_ok=True)
    seeds=load_seeds(args.seeds,1_000_000)
    db=queue_init(args.queue_db); queue_add(db,seeds)
    todo=queue_take(db,args.max_domains)
    totals={"seed_count":len(seeds),"already_completed":len(seeds)-len(todo),"processed":0,"requests":0,"pages":0,"errors":0,"evidence":0,"prospects":0,"elapsed_seconds":0.0}
    for domain in todo:
        row=validate_record(process(domain,args,totals)); write_jsonl(args.output,row)
        queue_finish(db,domain,row["status"],row.get("reason"))
        totals["processed"]+=1
        for key in ("requests","pages","errors","evidence"): totals[key]+=row["metrics"][key]
        totals["elapsed_seconds"]+=row["metrics"]["elapsed_seconds"]
        totals["prospects"]+=row["status"]=="prospect"
    latest={}
    for line in Path(args.output).read_text(encoding="utf-8").splitlines():
        try:
            item=json.loads(line); latest[item.get("domain")]=item
        except Exception: pass
    rows=list(latest.values())
    with open(args.csv,"w",newline="",encoding="utf-8") as f:
        w=csv.DictWriter(f,fieldnames=["domain","status","robots_status","offer_status","inventory_status","official_ad_page_count","source_urls","evidence_count","request_count","error_count"])
        w.writeheader()
        for r in rows: w.writerow({"domain":r.get("domain"),"status":r.get("status"),"robots_status":r.get("robots_status"),
          "offer_status":r.get("offer_status"),"inventory_status":r.get("inventory_status"),"official_ad_page_count":len(r.get("official_ad_page_urls",[])),"source_urls":";".join(r.get("source_urls",[])),
          "evidence_count":r.get("metrics",{}).get("evidence",0),"request_count":r.get("metrics",{}).get("requests",0),
          "error_count":r.get("metrics",{}).get("errors",0)})
    totals["unique_completed_total"]=db.execute("SELECT COUNT(*) FROM discovery_queue WHERE status='done'").fetchone()[0]
    totals["retryable_domains_remaining"]=db.execute("SELECT COUNT(*) FROM discovery_queue WHERE status='retry'").fetchone()[0]
    totals["queued_remaining"]=db.execute("SELECT COUNT(*) FROM discovery_queue WHERE status='pending'").fetchone()[0]
    db.close()
    totals["requests_per_second"]=round(totals["requests"]/max(0.001,totals["elapsed_seconds"]),3)
    print(json.dumps(totals,indent=2))
if __name__=="__main__": main()
