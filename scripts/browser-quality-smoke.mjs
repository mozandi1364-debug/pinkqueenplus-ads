import { chromium } from "playwright";

const url = process.env.SMOKE_URL || "https://mozandi1364-debug.github.io/pinkqueenplus-ads/";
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
    page.on("pageerror", error => pageErrors.push(error.message));
    const response = await page.goto(url, { waitUntil: "networkidle", timeout: 60000 });
    if (!response || !response.ok()) failures.push(`${viewport.name}: homepage HTTP response was not successful`);

    await page.locator("#public-listings").waitFor({ state: "visible", timeout: 15000 });
    await page.waitForFunction(() => {
      const root = document.querySelector("#public-listings");
      return root && !root.textContent.includes("Loading approved listings");
    }, { timeout: 30000 }).catch(() => {});

    const metrics = await page.evaluate(() => {
      const root = document.querySelector("#public-listings");
      const controls = [...document.querySelectorAll("input,textarea,select")].filter(el => {
        const style = getComputedStyle(el);
        return style.display !== "none" && style.visibility !== "hidden";
      });
      const missingLabels = controls.filter(el => {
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
      return {
        title: document.title,
        lang: document.documentElement.lang || null,
        viewportMeta: !!document.querySelector('meta[name="viewport"]'),
        h1Count: document.querySelectorAll("h1").length,
        listingText: root?.innerText || "",
        listingCards: root?.querySelectorAll(".listing-card").length || 0,
        horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth + 1,
        missingLabels,
        unnamedLinks,
        missingAltImages
      };
    });

    if (!metrics.title.includes("PinkQueenPlus Ads")) failures.push(`${viewport.name}: unexpected page title`);
    if (!metrics.lang) failures.push(`${viewport.name}: html lang attribute is missing`);
    if (!metrics.viewportMeta) failures.push(`${viewport.name}: viewport meta is missing`);
    if (metrics.h1Count < 1) failures.push(`${viewport.name}: no primary heading found`);
    if (!metrics.listingText.includes("There are no approved advertising opportunities published yet.") && metrics.listingCards === 0) {
      failures.push(`${viewport.name}: marketplace did not reach the expected empty state or render listing cards; state: ${metrics.listingText}`);
    }
    if (metrics.horizontalOverflow) failures.push(`${viewport.name}: horizontal page overflow detected`);
    if (pageErrors.length) failures.push(`${viewport.name}: browser errors: ${pageErrors.join("; ")}`);

    results.push({ viewport: viewport.name, ...metrics, pageErrors });
    await page.close();
  }
} finally {
  await browser.close();
}

console.log(JSON.stringify({ url, results, failures }, null, 2));
if (failures.length) process.exitCode = 1;
