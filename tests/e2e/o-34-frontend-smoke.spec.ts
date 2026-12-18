import { test, expect } from "@playwright/test";

/**
 * TestFarm case O-34 — All Phase 1 public frontend screens render cleanly on desktop and mobile.
 *
 * Public flow: no account or device fixture required.
 */
test.describe("O-34 · All Phase 1 public frontend screens render and function", () => {
  const routes = ["/", "/archive", "/scholars", "/community", "/auth"];

  test("renders public surfaces on desktop with zero uncaught page errors", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));

    await page.setViewportSize({ width: 1280, height: 800 });
    for (const route of routes) {
      const response = await page.goto(route);
      expect(response?.status()).toBeLessThan(400);
      await expect(page.locator("body")).toBeVisible();
    }

    expect(errors).toEqual([]);
  });

  test("renders public archive on mobile without horizontal overflow", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/archive");

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    );
    expect(overflow).toBe(false);
  });
});
