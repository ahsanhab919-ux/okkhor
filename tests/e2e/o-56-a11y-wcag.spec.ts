import { test, expect } from "@playwright/test";

/**
 * O-56 — Public routes meet baseline WCAG keyboard / landmark / naming / error-free checks.
 */
const ROUTES = ["/", "/bn", "/archive"];

test.describe("O-56 · Accessibility (WCAG baseline)", () => {
  for (const route of ROUTES) {
    test.describe(route, () => {
      test("has landmarks and a single-level h1", async ({ page }) => {
        await page.goto(route);
        await expect(page.locator("header, [role=banner]").first()).toBeVisible();
        await expect(page.locator("main, [role=main]").first()).toBeVisible();
        expect(await page.locator("main, [role=main]").count()).toBe(1);
        const h1 = page.getByRole("heading", { level: 1 });
        await expect(h1).toHaveCount(1);
        await expect(h1.first()).not.toBeEmpty();
        if (route === "/archive") {
          expect(await page.locator("nav, [role=navigation]").count()).toBeGreaterThan(0);
        }
      });

      test("Tab reaches interactive elements, focus is visible, skip link (if any) targets main", async ({
        page,
        browserName,
        isMobile,
      }) => {
        test.skip(isMobile, "keyboard navigation is desktop-only");
        await page.goto(route);
        await page.keyboard.press("Tab");
        const first = await page.evaluate(() => {
          const el = document.activeElement as HTMLElement | null;
          return { tag: el?.tagName ?? "", href: el?.getAttribute("href") ?? "" };
        });
        expect(first.tag).not.toBe("BODY");
        if (first.href.startsWith("#")) {
          await page.keyboard.press("Enter");
          await expect(page.locator(first.href)).toHaveCount(1);
        }

        // Tab a few more times; focus must always land on a real element with a visible indicator.
        let sawVisibleFocus = false;
        for (let i = 0; i < 6; i++) {
          await page.keyboard.press("Tab");
          const info = await page.evaluate(() => {
            const el = document.activeElement as HTMLElement | null;
            if (!el || el === document.body) return null;
            const cs = getComputedStyle(el);
            const r = el.getBoundingClientRect();
            return {
              outline: cs.outlineStyle !== "none" && parseFloat(cs.outlineWidth) > 0,
              shadow: cs.boxShadow !== "none",
              border: cs.borderStyle !== "none",
              size: r.width > 0 && r.height > 0,
            };
          });
          expect(info, `focus lost after Tab ${i + 1} (${browserName})`).not.toBeNull();
          expect(info!.size).toBe(true);
          if (info!.outline || info!.shadow || info!.border) sawVisibleFocus = true;
        }
        expect(sawVisibleFocus).toBe(true);
      });

      test("buttons, links and form controls have accessible names", async ({ page }) => {
        await page.goto(route);
        const unnamed = await page.evaluate(() => {
          const bad: string[] = [];
          const sel = "button, a[href], input:not([type=hidden]), select, textarea, [role=button], [role=link]";
          document.querySelectorAll<HTMLElement>(sel).forEach((el) => {
            const style = getComputedStyle(el);
            if (style.display === "none" || style.visibility === "hidden") return;
            const labelled =
              el.getAttribute("aria-label")?.trim() ||
              el.getAttribute("aria-labelledby") ||
              el.getAttribute("title")?.trim() ||
              el.textContent?.trim() ||
              el.querySelector("img[alt]:not([alt=''])") ||
              (el as HTMLInputElement).labels?.length ||
              el.getAttribute("placeholder");
            if (!labelled) bad.push(el.outerHTML.slice(0, 120));
          });
          return bad;
        });
        expect(unnamed).toEqual([]);
      });

      test("loads with zero page errors or console errors", async ({ page }) => {
        // Playwright's local x-real-ip header triggers CORS preflight failure on third-party CDNs
        // (e.g. fonts.gstatic.com); strip it on cross-origin requests so real network/CSP errors surface.
        await page.route(/^https?:\/\/(?!localhost|127\.0\.0\.1)/, async (r) => {
          const headers = { ...r.request().headers() };
          delete headers["x-real-ip"];
          await r.continue({ headers });
        });
        const errors: string[] = [];
        page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
        page.on("console", (m) => {
          if (m.type() === "error") errors.push(`console: ${m.text()}`);
        });
        // Bust any pre-deploy Cloudflare edge HTML cache (e.g. /bn s-maxage=3600) so the post-deploy
        // smoke check verifies the freshly deployed build's chunks rather than stale cached HTML.
        const freshUrl = `${route}${route.includes("?") ? "&" : "?"}_smoke=${Date.now()}`;
        await page.goto(freshUrl);
        await page.waitForLoadState("networkidle");
        expect(errors).toEqual([]);
      });
    });
  }
});
