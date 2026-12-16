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
 *
 * The gated title is *seed data*, not app state: QA's fixture set publishes one
 * (`npm run qa:seed:demo`) while a catalogue nobody has seeded — production's, until an editor
 * publishes a gated title — has none. With nothing to gate this skips with a reason rather than
 * failing, mirroring how the member specs treat a missing trusted device
 * (see tests/e2e/support/member.ts). The skip is reported in the smoke run, so an empty gated
 * catalogue stays visible instead of silently passing.
 */
const NO_GATED_EPISODE_REASON =
  "The catalogue exposes no members-only episode to gate; seed the fixture set with " +
  "`npm run qa:seed:demo`, which publishes a gated episode.";

test.describe("O-4 · A members-only episode is gated for a signed-out visitor", () => {
  test("shows the members gate and the sign-in link", async ({ page, request }) => {
    const response = await request.get("/api/episodes?limit=50");
    const { episodes } = (await response.json()) as {
      episodes: { accessLevel: string; researchItemId: string }[];
    };
    const gated = episodes.find((episode) => episode.accessLevel === "members_only");

    if (!gated) {
      test.skip(true, NO_GATED_EPISODE_REASON);
      return;
    }

    await page.goto(`/archive/${gated.researchItemId}`);
    await expect(page).toHaveURL(/\/archive\/[0-9a-zA-Z-]+$/);

    await expect(page.getByText("This video is for members")).toBeVisible();
    await expect(page.getByRole("link", { name: "Sign in to watch" })).toBeVisible();
  });
});
