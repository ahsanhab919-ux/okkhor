import { test, expect } from "@playwright/test";

/**
 * TestFarm case O-14 — An unknown address shows a not-found page with a browser title.
 *
 * Public flow: no account or device fixture required.
 */
test.describe("O-14 · An unknown address shows a not-found page with a browser title", () => {
  test("returns 404 with a populated document title", async ({ page }) => {
    const response = await page.goto("/en/this-route-does-not-exist-okkhor-404");

    expect(response?.status()).toBe(404);
    await expect(page).toHaveTitle(/\S+/);
    await expect(page.locator("body")).toContainText(/not found|404/i);
  });
});
