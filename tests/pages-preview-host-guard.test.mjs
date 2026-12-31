import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";
import { after, before, test } from "node:test";
import { isRestrictedPreviewHostname } from "../scripts/preview-host-guard.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
let outputDir;
let pagesWorker;

before(async () => {
  outputDir = await mkdtemp(path.join(os.tmpdir(), "pinkqueenplus-preview-guard-"));
  const build = spawnSync(process.execPath, [path.join(root, "scripts/build-pages.mjs")], {
    cwd: root,
    encoding: "utf8",
    env: { ...process.env, PAGES_OUTPUT_DIR: outputDir }
  });
  assert.equal(build.status, 0, `Pages build failed:\n${build.stdout}\n${build.stderr}`);
  await writeFile(path.join(outputDir, "package.json"), JSON.stringify({ type: "module" }));
  const workerUrl = pathToFileURL(path.join(outputDir, "_worker.js")).href;
  pagesWorker = (await import(workerUrl)).default;
});

after(async () => {
  if (outputDir) await rm(outputDir, { recursive: true, force: true });
});


test("hostname predicate matches only the Preview project and its subdomains", () => {
  assert.equal(isRestrictedPreviewHostname("pinkqueenplus-ads-preview.pages.dev"), true);
  assert.equal(isRestrictedPreviewHostname("preview-abc.pinkqueenplus-ads-preview.pages.dev"), true);
  assert.equal(isRestrictedPreviewHostname("PINKQUEENPLUS-ADS-PREVIEW.PAGES.DEV"), true);
  assert.equal(isRestrictedPreviewHostname("pinkqueenplus-ads-preview.pages.dev."), true);
  assert.equal(isRestrictedPreviewHostname("pinkqueenplus-ads-global.pages.dev"), false);
  assert.equal(isRestrictedPreviewHostname("not-pinkqueenplus-ads-preview.pages.dev"), false);
  assert.equal(isRestrictedPreviewHostname("pinkqueenplus-ads-preview.pages.dev.attacker.test"), false);
  assert.equal(isRestrictedPreviewHostname(null), false);
});

async function request(hostname) {
  let assetCalls = 0;
  const response = await pagesWorker.fetch(
    new Request(`https://${hostname}/`),
    {
      ASSETS: {
        async fetch() {
          assetCalls += 1;
          return new Response("public asset", {
            status: 200,
            headers: { "content-type": "text/plain" }
          });
        }
      }
    },
    {}
  );
  return { response, assetCalls };
}

for (const hostname of [
  "pinkqueenplus-ads-preview.pages.dev",
  "preview-abc.pinkqueenplus-ads-preview.pages.dev",
  "branch-name.pinkqueenplus-ads-preview.pages.dev",
  "PINKQUEENPLUS-ADS-PREVIEW.PAGES.DEV",
  "pinkqueenplus-ads-preview.pages.dev."
]) {
  test(`blocks Preview hostname ${hostname}`, async () => {
    const { response, assetCalls } = await request(hostname);
    assert.equal(response.status, 403);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.equal(response.headers.get("x-robots-tag"), "noindex, nofollow");
    assert.equal(assetCalls, 0, "blocked requests must not reach static assets");
  });
}

for (const hostname of [
  "pinkqueenplus-ads-global.pages.dev",
  "unrelated-project.pages.dev",
  "not-pinkqueenplus-ads-preview.pages.dev",
  "pinkqueenplus-ads-preview.pages.dev.attacker.test"
]) {
  test(`does not block unrelated hostname ${hostname}`, async () => {
    const { response, assetCalls } = await request(hostname);
    assert.equal(response.status, 200);
    assert.equal(await response.text(), "public asset");
    assert.equal(assetCalls, 1);
  });
}
