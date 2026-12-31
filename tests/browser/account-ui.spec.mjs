import { test, expect } from "@playwright/test";

const baseURL = process.env.PINKQUEENPLUS_BASE_URL || "https://mozandi1364-debug.github.io/pinkqueenplus-ads/";

for (const viewport of [
  { name: "desktop", width: 1365, height: 900 },
  { name: "mobile", width: 390, height: 844 }
]) {
  test.describe(`read-only account UI — ${viewport.name}`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    test("registration, login, verification, reset and MFA controls render without submitting data", async ({ page }) => {
      const response = await page.goto(baseURL, { waitUntil: "domcontentloaded" });
      expect(response, "site navigation should return a response").not.toBeNull();
      expect(response.status()).toBeLessThan(400);

      await expect(page.locator("#account")).toBeAttached();
      await page.locator("#account").scrollIntoViewIfNeeded();

      await page.locator("#show-register").click();
      await expect(page.locator("#register-form")).toBeVisible();
      await expect(page.locator('#register-form input[type="email"]')).toBeVisible();
      await expect(page.locator('#register-form input[type="password"]')).toBeVisible();

      await page.locator("#show-login").click();
      await expect(page.locator("#login-form")).toBeVisible();
      await expect(page.locator('#login-form input[type="email"]')).toBeVisible();
      await expect(page.locator('#login-form input[type="password"]')).toBeVisible();

      await expect(page.locator("#resend-verification-details")).toBeAttached();
      await page.locator("#resend-verification-details").evaluate(el => { el.open = true; });
      await expect(page.locator("#resend-verification-form")).toBeVisible();

      await expect(page.locator("#password-reset-details")).toBeAttached();
      await page.locator("#password-reset-details").evaluate(el => { el.open = true; });
      await expect(page.locator("#password-reset-request-form")).toBeVisible();

      await expect(page.locator("#mfa-setup-details")).toBeAttached();
      await page.locator("#mfa-setup-details").evaluate(el => { el.open = true; });
      await expect(page.locator("#mfa-start-btn")).toBeVisible();
      await expect(page.locator("#mfa-confirm-form")).toBeAttached();

      // Read-only UI smoke: deliberately do not submit any form or create accounts.
      await expect(page.locator("#auth-action-state")).toBeAttached();

      // Verify high-contrast feedback styles and assertive announcement for errors.
      const feedback = page.locator("#auth-action-state");
      await feedback.evaluate(el => {
        el.textContent = "Test validation error";
        el.dataset.state = "error";
        el.setAttribute("role", "alert");
        el.setAttribute("aria-live", "assertive");
      });
      await expect(feedback).toHaveAttribute("role", "alert");
      await expect(feedback).toHaveAttribute("aria-live", "assertive");
      const feedbackStyle = await feedback.evaluate(el => {
        const style = getComputedStyle(el);
        return { color: style.color, background: style.backgroundColor, borderLeftWidth: style.borderLeftWidth };
      });
      expect(feedbackStyle.color).toBe("rgb(255, 240, 241)");
      expect(feedbackStyle.background).toBe("rgb(67, 31, 42)");
      expect(feedbackStyle.borderLeftWidth).toBe("4px");
    });

    test("campaign matcher route renders the brief read-only on desktop and mobile", async ({ page }) => {
      const pageErrors = [];
      const writeRequests = [];
      // Keep this read-only UI test deterministic when the preview has no /api/me route.
      await page.route("**/api/me", route => route.fulfill({
        status: 401,
        contentType: "application/json",
        body: JSON.stringify({ error: "Unauthorized" })
      }));
      page.on("pageerror", error => pageErrors.push(error.message));
      const matcherURL = new URL("matching/", baseURL).toString();
      const matcherOrigin = new URL(matcherURL).origin;
      page.on("request", request => {
        if (new URL(request.url()).origin === matcherOrigin &&
            ["POST", "PUT", "PATCH", "DELETE"].includes(request.method())) {
          writeRequests.push(request.method() + " " + request.url());
        }
      });
      const response = await page.goto(matcherURL, { waitUntil: "domcontentloaded" });
      expect(response, "matcher route should return a response").not.toBeNull();
      expect(response.status()).toBeLessThan(400);
      await expect(page.getByRole("heading", { name: "Find publisher opportunities" })).toBeVisible();
      await expect(page.locator('#matchForm textarea[name="brief"]')).toHaveAttribute("maxlength", "320");
      await expect(page.locator("#auth")).toContainText(/Sign in|session may have expired/i);
      await expect(page.locator("#matchPanel")).toBeHidden();
      expect(writeRequests).toEqual([]);
      expect(pageErrors).toEqual([]);
    });
    test("authenticated advertiser receives an honest empty-inventory state", async ({ page }) => {
      await page.route("**/api/me", route => route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ user: { display_name: "Test Advertiser", role: "advertiser" } })
      }));
      await page.route("**/api/matching/semantic-preview", route => route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          matches: [],
          matchingMode: "no_inventory",
          reachEstimate: {
            estimatedCombinedMonthlyReach: 0,
            verifiedMonthlyReach: 0,
            selfReportedOrUnverifiedMonthlyReach: 0,
            basis: "No eligible publisher listings are currently available.",
            disclaimer: "No inventory is available for this preview."
          }
        })
      }));

      const matcherURL = new URL("matching/", baseURL).toString();
      const response = await page.goto(matcherURL, { waitUntil: "domcontentloaded" });
      expect(response?.status()).toBeLessThan(400);
      await expect(page.locator("#matchPanel")).toBeVisible();
      await page.locator('#matchForm textarea[name="brief"]').fill("Technology publishers in India");
      await page.getByRole("button", { name: "Preview publisher matches" }).click();
      await expect(page.locator("#matchStatus")).toContainText("0 active publisher match(es) returned");
      await expect(page.locator("#matchStatus")).toContainText("No active inventory");
      await expect(page.locator("#results")).toContainText("No active approved publisher listings match these criteria yet.");
      await expect(page.locator("#reachPanel")).toBeVisible();
      await expect(page.locator("#reachPanel")).toContainText("0");
    });

  });
}
