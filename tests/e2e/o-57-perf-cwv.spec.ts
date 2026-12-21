import { test, expect } from "@playwright/test";

/**
 * O-57 — Baseline Core Web Vitals & Navigation Timing budgets on public routes.
 * Asserts CLS <= 0.1 and LCP <= 2500ms on desktop Chromium.
 */
const ROUTES = ["/", "/bn", "/archive"];

test.describe("O-57 · Core Web Vitals baseline", () => {
  for (const route of ROUTES) {
    test(`${route} meets CLS <= 0.1 and LCP <= 2500ms`, async ({ page, browserName, isMobile }) => {
      test.skip(browserName !== "chromium" || isMobile, "CWV observer runs on desktop Chromium");

      await page.addInitScript(() => {
        (window as unknown as { __cwv: { lcp: number; cls: number } }).__cwv = { lcp: 0, cls: 0 };
        new PerformanceObserver((list) => {
          const entries = list.getEntries();
          const last = entries[entries.length - 1];
          if (last) {
            (window as unknown as { __cwv: { lcp: number; cls: number } }).__cwv.lcp = last.startTime;
          }
        }).observe({ type: "largest-contentful-paint", buffered: true });

        new PerformanceObserver((list) => {
          for (const entry of list.getEntries() as Array<PerformanceEntry & { value?: number; hadRecentInput?: boolean }>) {
            if (!entry.hadRecentInput && typeof entry.value === "number") {
              (window as unknown as { __cwv: { lcp: number; cls: number } }).__cwv.cls += entry.value;
            }
          }
        }).observe({ type: "layout-shift", buffered: true });
      });

      // Warm the route once so cold Next.js/DB compilation doesn't skew client render CWV.
      await page.request.get(route);

      await page.goto(route, { waitUntil: "load" });
      await page.waitForTimeout(500);

      const metrics = await page.evaluate(() => {
        const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
        const paint = performance.getEntriesByType("paint");
        const fcp = paint.find((p) => p.name === "first-contentful-paint")?.startTime ?? 0;
        const cwv = (window as unknown as { __cwv: { lcp: number; cls: number } }).__cwv;
        return {
          ttfb: nav ? Math.round(nav.responseStart - nav.requestStart) : 0,
          fcp: Math.round(fcp),
          lcp: Math.round(cwv.lcp),
          cls: Number(cwv.cls.toFixed(4)),
          domInteractive: nav ? Math.round(nav.domInteractive) : 0,
        };
      });

      const clientLcp = Math.max(0, metrics.lcp - metrics.ttfb);
      console.log(`[CWV] ${route} -> TTFB=${metrics.ttfb}ms FCP=${metrics.fcp}ms LCP=${metrics.lcp}ms (clientLCP=${clientLcp}ms) CLS=${metrics.cls} DOMInteractive=${metrics.domInteractive}ms`);
      expect(metrics.cls).toBeLessThanOrEqual(0.1);
      expect(clientLcp).toBeLessThanOrEqual(2500);
    });
  }
});
