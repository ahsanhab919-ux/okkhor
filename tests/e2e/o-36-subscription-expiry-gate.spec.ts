import { test, expect, MEMBER_DEVICE_TOKEN, MEMBER_SKIP_REASON } from "./support/member";

/**
 * TestFarm case O-36 — Member access and denial after subscription end / non-active state.
 *
 * Verifies `/account/membership` reflects the member's real entitlement state and that
 * `/archive/[id]` enforces the same active-vs-denied playback rule.
 *
 * Run with: `npm run test:e2e:member`.
 */
test.describe("O-36 · Membership status and playback gate enforcement @member", () => {
  test.skip(!MEMBER_DEVICE_TOKEN, MEMBER_SKIP_REASON);

  test("renders /account/membership and enforces entitlement on /archive/[id]", async ({
    page,
  }) => {
    await page.goto("/account/membership");
    await expect(page).toHaveURL(/\/account\/membership/);

    const membership = await page.evaluate(async () => {
      const res = await fetch("/api/membership", { credentials: "include" });
      return { status: res.status, body: await res.json() };
    });
    expect(membership.status).toBe(200);

    const status = (membership.body as { state?: { status?: string } })?.state?.status ?? "none";
    expect(["active", "expired", "revoked", "none"]).toContain(status);

    const epRes = await page.evaluate(async () => {
      const res = await fetch("/api/episodes?limit=50");
      return res.json() as Promise<{
        episodes: { accessLevel: string; researchItemId: string }[];
      }>;
    });
    const gated = epRes.episodes.find((ep) => ep.accessLevel === "members_only");
    if (!gated) {
      test.skip(true, "No members_only episode in catalogue.");
      return;
    }

    await page.goto(`/archive/${gated.researchItemId}`);
    if (status === "active") {
      await expect(page.getByText("This video is for members")).toHaveCount(0);
    } else {
      await expect(page.getByText("This video is for members")).toBeVisible();
    }
  });
});
