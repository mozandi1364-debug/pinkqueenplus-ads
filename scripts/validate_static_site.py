#!/usr/bin/env python3
"""Dependency-free static checks for the PinkQueenPlus Ads GitHub Pages site."""
from html.parser import HTMLParser
from pathlib import Path
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]
HTML_FILES = sorted(ROOT.glob("*.html"))
errors = []

class AuditParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.ids = []
        self.fragments = []
        self.local_files = []
        self.ears = []
        self.hair_parts = []
        self.scripts = []
        self.current_script = None
        self.h1_count = 0

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if "id" in attrs:
            self.ids.append(attrs["id"])
        if tag == "h1":
            self.h1_count += 1
        if tag == "a" and attrs.get("href"):
            href = attrs["href"].strip()
            if href.startswith("#") and len(href) > 1:
                self.fragments.append(href[1:])
            elif href and not href.startswith(("https://", "http://", "mailto:", "tel:", "javascript:")):
                path = href.split("#", 1)[0].split("?", 1)[0]
                if path and path not in (".", "./") and not path.endswith("/"):
                    self.local_files.append(path)
        if attrs.get("data-pinky-ear"):
            self.ears.append(attrs["data-pinky-ear"])
        if attrs.get("data-pinky-hair"):
            self.hair_parts.append(attrs["data-pinky-hair"])
        if tag == "script":
            self.current_script = {"type": attrs.get("type", ""), "src": attrs.get("src"), "text": ""}
            if attrs.get("src"):
                self.current_script = None
            else:
                self.scripts.append(self.current_script)

    def handle_data(self, data):
        if self.current_script is not None:
            self.current_script["text"] += data

    def handle_endtag(self, tag):
        if tag == "script":
            self.current_script = None

if not HTML_FILES:
    errors.append("No HTML pages found.")

for page in HTML_FILES:
    parser = AuditParser()
    parser.feed(page.read_text(encoding="utf-8"))
    duplicates = sorted({item for item in parser.ids if parser.ids.count(item) > 1})
    if duplicates:
        errors.append(f"{page.name}: duplicate IDs: {duplicates}")
    missing = sorted(set(parser.fragments) - set(parser.ids))
    if missing:
        errors.append(f"{page.name}: missing fragment targets: {missing}")
    for target in parser.local_files:
        if not (ROOT / target).is_file():
            errors.append(f"{page.name}: local link target does not exist: {target}")
    for index, script in enumerate(parser.scripts):
        if not script["text"].strip():
            continue
        suffix = ".mjs" if script["type"] == "module" else ".js"
        with tempfile.NamedTemporaryFile("w", suffix=suffix, encoding="utf-8", delete=False) as tmp:
            tmp.write(script["text"])
            temp_path = tmp.name
        result = subprocess.run(["node", "--check", temp_path], capture_output=True, text=True)
        Path(temp_path).unlink(missing_ok=True)
        if result.returncode:
            errors.append(f"{page.name}: inline script {index + 1} syntax error: {result.stderr.strip()}")

home = ROOT / "index.html"
if home.exists():
    source = home.read_text(encoding="utf-8")
    parser = AuditParser()
    parser.feed(source)
    if sorted(parser.ears) != ["left", "right"]:
        errors.append(f"index.html: Pinky must have exactly two labelled ears (found {parser.ears}).")
    if sorted(parser.hair_parts) != ["high-ponytail", "pink-scrunchie", "swept-strands"]:
        errors.append(f"index.html: Pinky's ponytail, swept hair and pink scrunchie must remain distinct hair elements (found {parser.hair_parts}).")
    if "earthGroup.rotation.y=initialEarthRotation+(Math.PI*2/60)*elapsed;" not in source:
        errors.append("index.html: globe rotation must use elapsed time for one revolution per 60 seconds.")
    if 'canvas.dataset.rotationPeriodSeconds="60"' not in source or 'canvas.dataset.motionMode=reduced?"reduced":"animated"' not in source:
        errors.append("index.html: globe rotation period and motion-mode metadata are missing.")
    if "renderFrame();" not in source or "new THREE.CanvasTexture(surface)" not in source or "makeEarthSurface" not in source or "makeNightTexture" not in source:
        errors.append("index.html: procedural Earth, city-light and reduced-motion rendering paths are incomplete.")
    if "motionQuery.addEventListener" not in source or "prefers-reduced-motion" not in source:
        errors.append("index.html: dynamic reduced-motion preference handling is missing.")
    if "webglcontextlost" not in source or "data-webgl-fallback" not in source:
        errors.append("index.html: WebGL context-loss fallback is missing.")
    if 'class="room-scene"' not in source or "room-window" not in source or "room-sofa" not in source or "room-laptop" not in source or "room-plant" not in source:
        errors.append("index.html: reference reference room set (window, sofa, laptop and plant) is incomplete.")
    if "width:min(100vw,1500px)" not in source or "translateX(-50%)" not in source:
        errors.append("index.html: reference hero must break out of the narrow wrapper and span the viewport.")
    for detail in ("facial-highlights", "hair-strands", "clothing-finish", "sneaker-laces"):
        if f'data-pinky-detail="{detail}"' not in source:
            errors.append(f"index.html: Pinky visual detail group is missing: {detail}.")
    if __import__("re").search(r"<style\b[^>]*>(?:(?!</style>)[\s\S])*?<style\b", source, __import__("re").I):
        errors.append("index.html: nested style tags detected; each stylesheet must be a separate valid HTML element.")
    css = "\n".join(__import__("re").findall(r"<style[^>]*>([\s\S]*?)</style>", source, __import__("re").I))
    css = __import__("re").sub(r"/\*[\s\S]*?\*/", "", css)
    if css.count("{") != css.count("}"):
        errors.append(f"index.html: CSS braces are unbalanced ({css.count('{')} opening, {css.count('}')} closing).")
    if "<title>PinkQueenPlus Ads | Free Global Advertising Marketplace</title>" not in source:
        errors.append("index.html: marketplace page title is missing.")
    if parser.h1_count != 1:
        errors.append(f"index.html: expected one H1, found {parser.h1_count}.")

if errors:
    print("STATIC SITE CHECKS: FAIL")
    for error in errors:
        print(f"- {error}")
    raise SystemExit(1)

print(f"STATIC SITE CHECKS: PASS ({len(HTML_FILES)} HTML pages)")
print("Unique IDs, fragment links, local HTML links, inline JavaScript syntax, exactly two Pinky ears, distinct ponytail elements, elapsed-time 60-second globe rotation, procedural Earth/city-light textures, reduced-motion changes, WebGL context fallback, CSS balance, full-bleed room stage, Pinky detail groups, title, and one H1 verified.")
