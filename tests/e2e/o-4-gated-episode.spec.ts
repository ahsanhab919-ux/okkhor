import { test, expect } from "@playwright/test";

/**
 * TestFarm case O-4 — A members-only episode is gated for a signed-out visitor.
 *
 * Data-driven: the public episodes API names the members-only episode, so the test navigates
 * straight to its monograph. The rail cannot be used as the signal here — a card without the
 * "Free to watch" chip is either a members-only episode or a monograph that has no episode at all
 * (which is not gated). The API distinguishes them on every environment.
 *
 * Public flow: no account or device fixture required.
 */
test.describe("O-4 · A members-only episode is gated for a signed-out visitor", () => {
  test("shows the members gate and the sign-in link", async ({ page, request }) => {
    const response = await request.get("/api/episodes?limit=50");
    const { episodes } = (await response.json()) as {
      episodes: { accessLevel: string; researchItemId: string }[];
    };
    const gated = episodes.find((episode) => episode.accessLevel === "members_only");

    if (!gated) {
      throw new Error("The catalogue exposes no members-only episode to gate.");
    }

    await page.goto(`/archive/${gated.researchItemId}`);
    await expect(page).toHaveURL(/\/archive\/[0-9a-zA-Z-]+$/);

    await expect(page.getByText("This video is for members")).toBeVisible();
    await expect(page.getByRole("link", { name: "Sign in to watch" })).toBeVisible();
  });
});
