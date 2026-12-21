import { test, expect } from "@playwright/test";

/**
 * O-55 — Public pages render responsively across browsers (no horizontal overflow, EN + BN).
 */
const VIEWPORTS = [
  { width: 320, height: 640 },
  { width: 375, height: 667 },
  { width: 768, height: 1024 },
  { width: 1280, height: 800 },
  { width: 1920, height: 1080 },
];
const ROUTES = [
  { path: "/", label: "EN" },
  { path: "/bn", label: "BN" },
];

test.describe("O-55 · Responsive cross-browser rendering", () => {
  for (const route of ROUTES) {
    for (const vp of VIEWPORTS) {
      test(`${route.label} ${route.path} has no horizontal overflow at ${vp.width}px`, async ({ page }) => {
        await page.setViewportSize(vp);
        await page.goto(route.path);
        await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();

        const { scrollWidth, clientWidth } = await page.evaluate(() => ({
          scrollWidth: document.documentElement.scrollWidth,
          clientWidth: document.documentElement.clientWidth,
        }));
        expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
      });
    }
  }

  test("EN renders lang=en and BN renders Bengali copy", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("lang", /^en/);
    await page.goto("/bn");
    await expect(page.locator("html")).toHaveAttribute("lang", "bn");
    await expect(page.locator("body")).toContainText(/[\u0980-\u09FF]{3,}/);
  });

  for (const vp of [VIEWPORTS[0], VIEWPORTS[4]]) {
    test(`key interactive elements are visible and reachable at ${vp.width}px`, async ({ page }) => {
      await page.setViewportSize(vp);
      await page.goto("/");
      const cta = page.getByRole("link", { name: /Explore Library/ }).first();
      await expect(cta).toBeVisible();
      await cta.scrollIntoViewIfNeeded();
      const box = await cta.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.width).toBeGreaterThan(0);
      expect(box!.height).toBeGreaterThan(0);
    });
  }
});
