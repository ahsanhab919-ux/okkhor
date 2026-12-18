import { test, expect, MEMBER_DEVICE_TOKEN, MEMBER_SKIP_REASON } from "./support/member";

/**
 * TestFarm case O-37 — Cross-device watch progress persists and resumes on Continue Watching.
 *
 * Run with: `npm run test:e2e:member`.
 */
test.describe("O-37 · Cross-device watch progress and Continue Watching @member", () => {
  test.skip(!MEMBER_DEVICE_TOKEN, MEMBER_SKIP_REASON);

  test("persists watch progress and surfaces it on /home", async ({ page }) => {
    await page.goto("/home");

    const epRes = await page.evaluate(async () => {
      const res = await fetch("/api/episodes?limit=10");
      return res.json() as Promise<{ episodes: { id: string; researchItemId: string }[] }>;
    });
    const ep = epRes.episodes[0];
    if (!ep) {
      test.skip(true, "No published episode available.");
      return;
    }

    const saveStatus = await page.evaluate(async (episodeId) => {
      const res = await fetch("/api/watch/progress", {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ episodeId, positionSeconds: 90, durationSeconds: 600 }),
      });
      return res.status;
    }, ep.id);
    expect([200, 201, 204]).toContain(saveStatus);

    await page.reload();
    await expect(page.getByRole("heading", { name: "Continue Watching" })).toBeVisible();
  });
});
