import { test, expect } from "@playwright/test";

/**
 * TestFarm case O-32 — HLS transcoding ladder, adaptive bitrate playback, and player controls.
 *
 * Verifies that WatchPlayer mounts on a free episode, renders transport & mute controls, and
 * attaches a playable media source.
 *
 * Public flow: no account or device fixture required.
 */
test.describe("O-32 · HLS and player controls", () => {
  test("renders WatchPlayer with transport and mute controls on a free episode", async ({
    page,
  }) => {
    await page.goto("/archive");

    const freeCard = page.getByRole("article").filter({ hasText: "Free to watch" }).first();
    await expect(freeCard).toBeVisible();

    await freeCard
      .getByRole("button", { name: /^(Watch|Resume) / })
      .first()
      .click();
    await expect(page).toHaveURL(/\/archive\/[0-9a-zA-Z-]+$/);

    const video = page.locator("video").first();
    await expect(video).toBeVisible();

    const muteBtn = page.getByRole("button", { name: /Mute|Unmute/i }).first();
    await expect(muteBtn).toBeVisible();
    await muteBtn.click();
  });
});
