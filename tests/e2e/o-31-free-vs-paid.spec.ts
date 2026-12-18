import { test, expect, MEMBER_DEVICE_TOKEN, MEMBER_SKIP_REASON } from "./support/member";

/**
 * TestFarm case O-31 — Free user vs Paid user access control.
 *
 * Verifies that an authenticated member without an active paid membership can play free samples
 * but is gated on members-only episodes (or unlocks them if the fixture account holds an active
 * membership).
 *
 * Run with: `npm run test:e2e:member`.
 */
test.describe("O-31 · Free user vs Paid user access control @member", () => {
  test.skip(!MEMBER_DEVICE_TOKEN, MEMBER_SKIP_REASON);

  test("enforces membership gate on members-only episodes according to entitlement", async ({
    page,
  }) => {
    await page.goto("/archive");

    const membershipRes = await page.evaluate(async () => {
      const res = await fetch("/api/membership", { credentials: "include" });
      return { status: res.status, body: await res.json() };
    });
    expect(membershipRes.status).toBe(200);

    const epRes = await page.evaluate(async () => {
      const res = await fetch("/api/episodes?limit=50");
      return res.json() as Promise<{
        episodes: { id: string; accessLevel: string; researchItemId: string }[];
      }>;
    });

    const gated = epRes.episodes.find((ep) => ep.accessLevel === "members_only");
    if (!gated) {
      test.skip(true, "No members_only episode in catalogue to test.");
      return;
    }

    await page.goto(`/archive/${gated.researchItemId}`);
    const isActiveMember = Boolean(
      (membershipRes.body as { state?: { status?: string } })?.state?.status === "active",
    );

    if (isActiveMember) {
      await expect(page.getByText("This video is for members")).toHaveCount(0);
    } else {
      await expect(page.getByText("This video is for members")).toBeVisible();
    }
  });
});
