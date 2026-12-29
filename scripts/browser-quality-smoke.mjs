import { chromium } from "playwright";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const axePath = require.resolve("axe-core/axe.min.js");
const url = process.env.SMOKE_URL || "https://mozandi1364-debug.github.io/pinkqueenplus-ads/";
const api = process.env.HIVE_API_URL || "https://pinkqueenplus-ads-api.mo-zandi1364.workers.dev";
const adminKey = process.env.HIVE_ADMIN_KEY;
const browser = await chromium.launch({ headless: true });
const failures = [];
const results = [];

try {
  for (const viewport of [
    { name: "mobile", width: 375, height: 812 },
    { name: "desktop", width: 1365, height: 768 }
  ]) {
    const page = await browser.newPage({ viewport: { width: viewport.width, height: viewport.height } });
    const pageErrors = [];
    const failedRequests = [];
    page.on("pageerror", error => pageErrors.push(error.message));
    page.on("requestfailed", request => failedRequests.push({ url: request.url(), error: request.failure()?.errorText || "request failed" }));
    const response = await page.goto(url, { waitUntil: "networkidle", timeout: 60000 });
    if (!response || !response.ok()) failures.push(`${viewport.name}: homepage HTTP response was not successful`);

    await page.locator("#public-listings").waitFor({ state: "visible", timeout: 15000 });
    await page.waitForFunction(() => {
      const root = document.querySelector("#public-listings");
      return root && !root.textContent.includes("Loading approved listings");
    }, { timeout: 30000 }).catch(() => {});

    await page.addScriptTag({ path: axePath });
    const audit = await page.evaluate(async () => {
      const root = document.querySelector("#public-listings");
      const controls = [...document.querySelectorAll("input,textarea,select,button")].filter(el => {
        const style = getComputedStyle(el);
        return style.display !== "none" && style.visibility !== "hidden";
      });
      const missingLabels = controls.filter(el => {
        if (el.tagName === "BUTTON") return !el.textContent.trim() && !el.getAttribute("aria-label") && !el.getAttribute("aria-labelledby");
        const id = el.id;
        return !el.getAttribute("aria-label") &&
          !el.getAttribute("aria-labelledby") &&
          !(id && document.querySelector(`label[for="${CSS.escape(id)}"]`)) &&
          !el.closest("label");
      }).length;
      const unnamedLinks = [...document.querySelectorAll("a")].filter(a =>
        !a.textContent.trim() && !a.getAttribute("aria-label") && !a.querySelector("img[alt]")
      ).length;
      const missingAltImages = [...document.querySelectorAll("img")].filter(img => !img.hasAttribute("alt")).length;
      const canonical = document.querySelector('link[rel="canonical"]')?.href || null;
      const description = document.querySelector('meta[name="description"]')?.content || null;
      const jsonLd = [...document.querySelectorAll('script[type="application/ld+json"]')].map(el => {
        try { return JSON.parse(el.textContent); } catch { return { invalid: true }; }
      });
      const nav = performance.getEntriesByType("navigation")[0];
      const timing = nav ? { domContentLoadedMs: Math.round(nav.domContentLoadedEventEnd), loadMs: Math.round(nav.loadEventEnd), transferSize: nav.transferSize } : null;
      const axe = await window.axe.run(document, { runOnly: { type: "tag", values: ["wcag2a","wcag2aa","wcag21a","wcag21aa","best-practice"] } });
      const violations = axe.violations.map(v => ({ id: v.id, impact: v.impact, nodes: v.nodes.map(n => ({ target: n.target, html: n.html, failureSummary: n.failureSummary })), help: v.help }));
      return {
        title: document.title,
        lang: document.documentElement.lang || null,
        viewportMeta: !!document.querySelector('meta[name="viewport"]'),
        description,
        canonical,
        h1Count: document.querySelectorAll("h1").length,
        listingText: root?.innerText || "",
        listingCards: root?.querySelectorAll(".listing-card").length || 0,
        horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth + 1,
        missingLabels,
        unnamedLinks,
        missingAltImages,
        structuredDataCount: jsonLd.length,
        structuredDataInvalid: jsonLd.some(x => x?.invalid),
        timing,
        axeViolations: violations,
        axePasses: axe.passes.length
      };
    });

    const keyboard = [];
    const keyboardSeen = new Set();
    for (let tab = 0; tab < 30; tab += 1) {
      await page.keyboard.press("Tab");
      const focused = await page.evaluate(() => {
        const el = document.activeElement;
        if (!el || el === document.body) return null;
        const path = [];
        for (let node = el; node && node !== document.body; node = node.parentElement) {
          let sameTagIndex = 0;
          for (let sibling = node.previousElementSibling; sibling; sibling = sibling.previousElementSibling) {
            if (sibling.tagName === node.tagName) sameTagIndex += 1;
          }
          path.unshift(node.tagName.toLowerCase() + ":" + sameTagIndex);
        }
        const style = getComputedStyle(el);
        const rect = el.getBoundingClientRect();
        const visible = style.display !== "none" && style.visibility !== "hidden" &&
          rect.width > 0 && rect.height > 0;
        const focusVisible = el.matches(":focus-visible");
        const indicatorVisible = focusVisible &&
          ((style.outlineStyle !== "none" && style.outlineStyle !== "hidden" && parseFloat(style.outlineWidth) > 0) ||
            (style.boxShadow !== "none" && style.boxShadow !== ""));
        return {
          path: path.join(">"),
          tag: el.tagName,
          role: el.getAttribute("role"),
          label: (el.getAttribute("aria-label") || el.innerText || el.getAttribute("href") || "").trim().slice(0, 100),
          visible,
          focusVisible,
          indicatorVisible,
          outline: style.outlineStyle + " " + style.outlineWidth,
          boxShadow: style.boxShadow
        };
      });
      if (!focused) continue;
      if (keyboardSeen.has(focused.path)) break;
      keyboardSeen.add(focused.path);
      keyboard.push(focused);
    }
    const keyboardSummary = {
      visited: keyboard.length,
      focusIndicatorFailures: keyboard.filter(item => !item.visible || !item.focusVisible || !item.indicatorVisible)
    };
    if (keyboard.length === 0) failures.push(`${viewport.name}: keyboard navigation did not reach a focusable element`);
    if (keyboardSummary.focusIndicatorFailures.length) {
      failures.push(`${viewport.name}: ${keyboardSummary.focusIndicatorFailures.length} keyboard stops lack a visible focus indicator`);
    }

    if (!audit.title.includes("PinkQueenPlus Ads")) failures.push(`${viewport.name}: unexpected page title`);
    if (!audit.lang) failures.push(`${viewport.name}: html lang attribute is missing`);
    if (!audit.viewportMeta) failures.push(`${viewport.name}: viewport meta is missing`);
    if (audit.h1Count < 1) failures.push(`${viewport.name}: no primary heading found`);
    if (!audit.listingText.includes("There are no approved advertising opportunities published yet.") && audit.listingCards === 0) {
      failures.push(`${viewport.name}: marketplace did not reach the expected empty state or render listing cards; state: ${audit.listingText}`);
    }
    if (audit.horizontalOverflow) failures.push(`${viewport.name}: horizontal page overflow detected`);
    if (pageErrors.length) failures.push(`${viewport.name}: browser errors: ${pageErrors.join("; ")}`);
    results.push({ viewport: viewport.name, ...audit, keyboard: keyboardSummary, keyboardStops: keyboard, pageErrors, failedRequests });
    await page.close();
  }
} finally {
  await browser.close();
}

const mobile = results.find(x => x.viewport === "mobile");
const desktop = results.find(x => x.viewport === "desktop");
const allViolations = results.flatMap(x => x.axeViolations);
const hasContrastIssue = allViolations.some(x => x.id === "color-contrast");
const hasSeriousAxeIssue = allViolations.some(x => x.id !== "color-contrast" && ["serious","critical"].includes(x.impact));
const factors = [
  {
    factor: "mobile_layout",
    status: mobile && !mobile.horizontalOverflow && mobile.pageErrors.length === 0 ? "pass" : "needs_attention",
    evidence: { mobileViewport: "375x812", horizontalOverflow: mobile?.horizontalOverflow, pageErrors: mobile?.pageErrors }
  },
  {
    factor: "keyboard_access",
    status: results.every(x => x.keyboard.visited > 0 && x.keyboard.focusIndicatorFailures.length === 0) ? "pass" : "needs_attention",
    evidence: { keyboardFocus: results.map(x => ({ viewport: x.viewport, ...x.keyboard, sampledStops: x.keyboardStops })) },
    recommendation: "This bounded tab-order and focus-indicator sweep is not a full keyboard-only journey test; verify dialogs, menus, forms, escape behavior and screen-reader announcements manually."
  },
  {
    factor: "color_contrast",
    status: hasContrastIssue ? "needs_attention" : "observed",
    evidence: { axeViolations: allViolations.filter(x => x.id === "color-contrast") },
    recommendation: "Automated contrast results are a partial check; manually verify all states, gradients, images and interactive components."
  },
  {
    factor: "form_friction",
    status: results.some(x => x.missingLabels > 0) ? "needs_attention" : "pass",
    evidence: { missingAccessibleLabels: results.map(x => ({ viewport: x.viewport, count: x.missingLabels })) }
  },
  {
    factor: "seo_metadata",
    status: results.every(x => x.title && x.description && x.canonical && x.lang) ? "pass" : "needs_attention",
    evidence: { pages: results.map(x => ({ viewport: x.viewport, title: x.title, descriptionPresent: !!x.description, canonical: x.canonical, lang: x.lang })) }
  },
  {
    factor: "structured_data",
    status: results.some(x => x.structuredDataInvalid) ? "needs_attention" : results.every(x => x.structuredDataCount > 0) ? "observed" : "needs_attention",
    evidence: { pages: results.map(x => ({ viewport: x.viewport, structuredDataCount: x.structuredDataCount, invalid: x.structuredDataInvalid })) },
    recommendation: "Validate schema types and factual properties against visible page content before marking structured data complete."
  },
  {
    factor: "navigation_clarity",
    status: results.every(x => x.h1Count === 1 && x.unnamedLinks === 0) ? "pass" : "needs_attention",
    evidence: { pages: results.map(x => ({ viewport: x.viewport, h1Count: x.h1Count, unnamedLinks: x.unnamedLinks })) }
  },
  {
    factor: "asset_optimization",
    status: results.some(x => x.missingAltImages > 0) ? "needs_attention" : "observed",
    evidence: { pages: results.map(x => ({ viewport: x.viewport, missingAltImages: x.missingAltImages, timing: x.timing })) },
    recommendation: "Measure compressed asset sizes, responsive image delivery, caching and Core Web Vitals with repeated field/lab runs."
  },
  {
    factor: "screen_reader",
    status: hasSeriousAxeIssue ? "needs_attention" : "needs_external_probe",
    evidence: { axeViolations: allViolations, automatedPasses: results.map(x => ({ viewport: x.viewport, count: x.axePasses })) },
    recommendation: "Automated axe checks cannot replace NVDA/VoiceOver screen-reader testing of complete journeys."
  },
  {
    factor: "regression_testing",
    status: failures.length === 0 ? "pass" : "needs_attention",
    evidence: { failures, viewports: results.map(x => x.viewport) }
  }
];

console.log(JSON.stringify({ url, results, failures, factors }, null, 2));
if (adminKey && adminKey !== "skip") {
  const response = await fetch(api + "/api/admin/hive/quality/evidence", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Admin-Key": adminKey },
    body: JSON.stringify({ results: factors.map(item => ({ ...item, recommendation: item.recommendation || "Review this evidence and run the documented follow-up test before making a production change." })) })
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok || !body.success) throw new Error("Could not persist browser evidence: HTTP " + response.status + " " + JSON.stringify(body));
  console.log(JSON.stringify({ persisted: true, ...body }));
} else {
  console.log("Evidence persistence skipped for pull_request event; the authenticated production write runs after merge via workflow_dispatch or the daily schedule.");
}
if (failures.length) process.exitCode = 1;
