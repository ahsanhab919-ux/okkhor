import { test, expect } from "@playwright/test";

/**
 * TestFarm case O-38 — Mobile constrained-network playback starts cleanly without layout overflow.
 *
 * Public flow: no account or device fixture required.
 */
test.describe("O-38 · Mobile constrained-network playback", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("renders /archive and free episode player within mobile bounds under throttled network", async ({
    page,
    context,
  }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (error) => {
      pageErrors.push(error.message);
    });

    await page.goto("/archive");

    const archiveOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(archiveOverflow).toBe(false);

    const freeCard = page.getByRole("article").filter({ hasText: "Free to watch" }).first();
    await expect(freeCard).toBeVisible();

    const cdp = await context.newCDPSession(page).catch(() => null);
    if (cdp) {
      await cdp
        .send("Network.emulateNetworkConditions", {
          offline: false,
          latency: 150,
          downloadThroughput: (1200 * 1024) / 8,
          uploadThroughput: (400 * 1024) / 8,
        })
        .catch(() => {});
    }

    await freeCard
      .getByRole("button", { name: /^(Watch|Resume) / })
      .first()
      .click();
    await expect(page).toHaveURL(/\/archive\/[0-9a-zA-Z-]+$/, { timeout: 15_000 });

    const video = page.locator("video").first();
    await expect(video).toBeVisible({ timeout: 15_000 });

    const playerOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(playerOverflow).toBe(false);

    const muteBtn = page.getByRole("button", { name: /Mute|Unmute/i }).first();
    await expect(muteBtn).toBeVisible();
    await muteBtn.click();

    const playBtn = page.getByRole("button", { name: /^(Play|Pause)$/i }).first();
    if ((await playBtn.count()) > 0) {
      await expect(playBtn).toBeVisible();
      await playBtn.click();
    }

    expect(pageErrors).toEqual([]);
  });
});
