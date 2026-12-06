import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
import path from "node:path";

const baseURL = process.env.BASE_URL || "http://127.0.0.1:4173/";
const artifactDir = process.env.ARTIFACT_DIR || "artifacts";
await mkdir(artifactDir, { recursive: true });

const browser = await chromium.launch({
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage", "--enable-webgl", "--use-gl=angle", "--use-angle=swiftshader"]
});
const failures = [];
const reports = [];

try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
  const pageErrors = [];
  const consoleErrors = [];
  page.on("pageerror", error => pageErrors.push(error.message));
  page.on("console", message => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });

  await page.goto(baseURL, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForSelector(".reference-stage");
  await page.waitForFunction(() => { const canvas = document.querySelector("#world-globe"); return canvas && canvas.dataset.textureStatus && canvas.dataset.textureStatus !== "loading"; }, { timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(700);

  const inspect = async (label, width, height, screenshotName) => {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(900);
    const result = await page.evaluate(() => {
      const stage = document.querySelector(".reference-stage");
      const pinky = document.querySelector(".pinky-character");
      const canvas = document.querySelector("#world-globe");
      const rect = element => {
        const r = element.getBoundingClientRect();
        return { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height) };
      };
      return {
        viewport: { width: window.innerWidth, height: window.innerHeight },
        documentWidth: document.documentElement.scrollWidth,
        stage: rect(stage),
        pinky: rect(pinky),
        globe: rect(canvas),
        ears: pinky.querySelectorAll("[data-pinky-ear]").length,
        earNames: [...pinky.querySelectorAll("[data-pinky-ear]")].map(node => node.getAttribute("data-pinky-ear")).sort(),
        hairParts: [...pinky.querySelectorAll("[data-pinky-hair]")].map(node => node.getAttribute("data-pinky-hair")).sort(),
        globeTextureStatus: canvas.dataset.textureStatus || "not-set",
        rotationPeriodSeconds: canvas.dataset.rotationPeriodSeconds || "not-set",
        motionMode: canvas.dataset.motionMode || "not-set",
        webglFallback: canvas.dataset.webglFallback === "true",
        roomScene: Boolean(document.querySelector(".room-scene")),
        visibleFeatureCards: [...document.querySelectorAll(".feature-holo")].filter(node => node.getBoundingClientRect().width > 0).length,
        h1Count: document.querySelectorAll("h1").length,
        headingLines: (() => { const heading = document.querySelector(".hero-copy h1"); const range = document.createRange(); range.selectNodeContents(heading); return new Set([...range.getClientRects()].map(rect => Math.round(rect.y))).size; })(),
        headingStyle: (() => { const heading = document.querySelector(".hero-copy h1"); const style = getComputedStyle(heading); return { display: style.display, whiteSpace: style.whiteSpace, fontSize: style.fontSize, width: style.width, maxWidth: style.maxWidth, flexWrap: style.flexWrap }; })()
      };
    });

    if (result.stage.width < width - 2) failures.push(`${label}: hero stage is not full-bleed (${result.stage.width}px for ${width}px viewport).`);
    if (result.documentWidth > width + 1) failures.push(`${label}: horizontal page overflow (${result.documentWidth}px for ${width}px viewport).`);
    if (result.ears !== 2 || result.earNames.join(",") !== "left,right") failures.push(`${label}: Pinky does not have exactly two labelled ears.`);
    if (result.hairParts.join(",") !== "high-ponytail,pink-scrunchie,swept-strands") failures.push(`${label}: Pinky hair parts are incomplete or mislabelled.`);
    if (result.pinky.width < 80 || result.pinky.height < 160) failures.push(`${label}: Pinky SVG is not visibly laid out.`);
    if (result.globe.width < 120 || result.globe.height < 120) failures.push(`${label}: globe canvas is too small or collapsed.`);
    if (!result.roomScene) failures.push(`${label}: decorative room scene is missing.`);
    if (result.visibleFeatureCards !== 3) failures.push(`${label}: expected three visible feature cards, found ${result.visibleFeatureCards}.`);
    if (result.h1Count !== 1) failures.push(`${label}: expected exactly one H1.`);
    if (label.startsWith("desktop") && result.headingLines !== 1) failures.push(`${label}: marketplace H1 wraps onto more than one line.`);
    if (result.webglFallback) failures.push(`${label}: WebGL renderer entered fallback mode.`);
    if (result.globeTextureStatus === "not-set" || result.globeTextureStatus === "loading") failures.push(`${label}: globe module/textures did not reach a settled loading state.`);
    if (result.rotationPeriodSeconds !== "60") failures.push(`${label}: globe rotation metadata does not confirm a 60-second revolution.`);

    await page.locator(".reference-stage").screenshot({ path: path.join(artifactDir, screenshotName), animations: "disabled" });
    reports.push({ label, ...result });
  };

  await inspect("desktop-1440", 1440, 1000, "pinkqueenplus-desktop.png");
  await inspect("mobile-390", 390, 844, "pinkqueenplus-mobile.png");
  const reducedPage = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
  await reducedPage.goto(baseURL, { waitUntil: "domcontentloaded", timeout: 60000 });
  await reducedPage.waitForSelector("#world-globe");
  await reducedPage.waitForFunction(() => document.querySelector("#world-globe")?.dataset.motionMode === "reduced", { timeout: 20000 }).catch(() => {});
  const reducedMotionMode = await reducedPage.locator("#world-globe").getAttribute("data-motion-mode");
  if (reducedMotionMode !== "reduced") failures.push("reduced-motion: globe did not initialize in static render mode.");
  await reducedPage.close();

  if (pageErrors.length) failures.push("Browser page errors: " + pageErrors.join(" | "));
  reports.push({ browserConsoleErrors: consoleErrors });

  if (failures.length) {
    console.error("BROWSER VISUAL SMOKE: FAIL");
    for (const failure of failures) console.error("- " + failure);
    console.error(JSON.stringify(reports, null, 2));
    process.exitCode = 1;
  } else {
    console.log("BROWSER VISUAL SMOKE: PASS");
    console.log(JSON.stringify(reports, null, 2));
  }
} finally {
  await browser.close();
}
