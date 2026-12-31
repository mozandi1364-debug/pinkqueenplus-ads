import { test, expect } from "@playwright/test";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const axePath = require.resolve("axe-core/axe.min.js");
const baseURL = process.env.PINKQUEENPLUS_BASE_URL || "https://pinkqueenplus-ads-preview.pages.dev/";

const viewports = [
  { name: "desktop", width: 1365, height: 900 },
  { name: "mobile", width: 390, height: 844 }
];

async function runAxe(page) {
  await page.addScriptTag({ path: axePath });
  return page.evaluate(async () => {
    const result = await window.axe.run(document, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] }
    });
    return result.violations.map(item => ({
      id: item.id,
      impact: item.impact,
      help: item.help,
      nodes: item.nodes.map(node => ({ target: node.target, summary: node.failureSummary }))
    }));
  });
}

for (const viewport of viewports) {
  test.describe(`accessibility — ${viewport.name}`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height }, bypassCSP: true });

    for (const route of ["/", "/matching/"]) {
      test(`WCAG 2.1 A/AA scan ${route}`, async ({ page }) => {
        const errors = [];
        page.on("pageerror", error => errors.push(error.message));
        const response = await page.goto(new URL(route.replace(/^\//, ""), baseURL).toString(), {
          waitUntil: "domcontentloaded",
          timeout: 60000
        });
        expect(response, "page navigation should return an HTTP response").not.toBeNull();
        expect(response.status(), "page should be reachable on the isolated preview").toBeLessThan(400);

        const violations = await runAxe(page);
        const blocking = violations.filter(item => ["critical", "serious"].includes(item.impact));
        expect(blocking, JSON.stringify(blocking, null, 2)).toEqual([]);
        expect(errors, "page should not throw uncaught browser errors").toEqual([]);
        console.log(JSON.stringify({ route, viewport: viewport.name, axeViolations: violations }));
      });
    }

    test("keyboard focus remains visible and traversable", async ({ page }) => {
      const response = await page.goto(baseURL, { waitUntil: "domcontentloaded", timeout: 60000 });
      expect(response, "homepage should return an HTTP response").not.toBeNull();
      expect(response.status()).toBeLessThan(400);

      const visited = [];
      for (let index = 0; index < 24; index += 1) {
        await page.keyboard.press("Tab");
        const state = await page.evaluate(() => {
          const element = document.activeElement;
          if (!element || element === document.body) return null;
          const rect = element.getBoundingClientRect();
          const style = getComputedStyle(element);
          const visible = rect.width > 0 && rect.height > 0 &&
            style.display !== "none" && style.visibility !== "hidden";
          const outlineVisible = style.outlineStyle !== "none" && style.outlineWidth !== "0px";
          const shadowVisible = style.boxShadow !== "none";
          return {
            tag: element.tagName,
            name: (element.innerText || element.getAttribute("aria-label") || element.getAttribute("name") || "").trim().slice(0, 100),
            visible,
            focusIndicator: outlineVisible || shadowVisible,
            href: element.getAttribute("href")
          };
        });
        if (state) visited.push(state);
      }

      expect(visited.length, "Tab should reach interactive controls").toBeGreaterThan(3);
      expect(visited.every(item => item.visible), "keyboard focus must not move to hidden controls").toBe(true);
      expect(visited.some(item => item.focusIndicator), "at least one visible focus indicator must be present").toBe(true);
      console.log(JSON.stringify({ viewport: viewport.name, keyboardVisited: visited }));
    });
  });
}
