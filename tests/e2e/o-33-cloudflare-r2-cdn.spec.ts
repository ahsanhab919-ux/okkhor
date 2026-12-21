import { test, expect } from "@playwright/test";

/**
 * TestFarm case O-33 — Cloudflare edge Workers, R2 media delivery, and signed CDN tokens.
 *
 * Verifies that:
 * 1. The HLS broker rejects unauthenticated requests for members-only manifests (`401`/`403`).
 * 2. Archive cover assets load with `200` and an image `content-type`.
 */
test.describe("O-33 · Cloudflare edge and R2 media delivery", () => {
  test("rejects unauthenticated HLS manifest requests for gated episodes and serves cover assets", async ({
    page,
    request,
  }) => {
    const epRes = await request.get("/api/episodes?limit=50");
    expect(epRes.status()).toBe(200);
    const { episodes } = (await epRes.json()) as {
      episodes: { id: string; accessLevel: string }[];
    };

    const gated = episodes.find((ep) => ep.accessLevel === "members_only");
    if (gated) {
      const hlsRes = await request.get(`/api/media/hls/${gated.id}/master.m3u8`);
      expect([401, 403]).toContain(hlsRes.status());
    }

    await page.goto("/archive");
    const firstImg = page.locator("article img").first();
    await expect(firstImg).toBeVisible();
    const src = await firstImg.getAttribute("src");
    expect(src).toBeTruthy();

    if (src) {
      const imgRes = await request.get(src);
      expect(imgRes.status()).toBe(200);
      expect(imgRes.headers()["content-type"] ?? "").toMatch(/^image\//);
    }
  });
});
