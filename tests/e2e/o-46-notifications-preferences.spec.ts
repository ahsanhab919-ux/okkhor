import {
  expect,
  MEMBER_DEVICE_TOKEN,
  MEMBER_SKIP_REASON,
  test,
} from "./support/member";

/**
 * TestFarm case O-46 — Member manages notifications and account preferences.
 *
 * Run with: `npm run test:e2e:member`.
 */
test.describe("O-46 · Member manages notifications and account preferences @member", () => {
  test.skip(!MEMBER_DEVICE_TOKEN, MEMBER_SKIP_REASON);

  test("renders notifications list and unread count on /account/notifications", async ({
    page,
  }) => {
    await page.goto("/account/notifications");

    await expect(
      page.getByRole("heading", { name: "Notification Center" }),
    ).toBeVisible();

    // Status eyebrow renders either "{count} Unread Alerts" or "All Caught Up".
    await expect(page.getByText(/\d+\s+Unread Alerts|All Caught Up/)).toBeVisible();

    const unreadResponse = await page.evaluate(async () => {
      const res = await fetch("/api/notifications/unread-count", { credentials: "include" });
      return {
        status: res.status,
        body: (await res.json()) as { unread?: number },
      };
    });

    expect(unreadResponse.status).toBe(200);
    expect(typeof unreadResponse.body.unread).toBe("number");

    // Either the notification filter controls + list render, or the empty-inbox state renders.
    const emptyHeading = page.getByRole("heading", { name: "You are all caught up" });
    const filterAllButton = page.getByRole("button", { name: "All", exact: true });
    await expect(emptyHeading.or(filterAllButton)).toBeVisible();
  });

  test("updates a preference on /account/preferences, persists across reload, and restores it", async ({
    page,
  }) => {
    await page.goto("/account/preferences");

    await expect(page.getByRole("heading", { name: "Preferences" })).toBeVisible();

    const toggle = page.getByRole("switch", { name: "Weekly roundups" });
    await expect(toggle).toBeVisible();

    const initialChecked = (await toggle.getAttribute("aria-checked")) === "true";
    const toggledValue = String(!initialChecked);
    const originalValue = String(initialChecked);

    const saveButton = page.getByRole("button", { name: "Save archive settings" });

    // Toggle preference and save.
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-checked", toggledValue);
    await saveButton.click();
    await expect(page.getByText("Archive settings saved.")).toBeVisible();

    // Reload and verify persistence.
    await page.reload();
    const reloadedToggle = page.getByRole("switch", { name: "Weekly roundups" });
    await expect(reloadedToggle).toBeVisible();
    await expect(reloadedToggle).toHaveAttribute("aria-checked", toggledValue);

    // Restore original value so shared member state stays clean.
    await reloadedToggle.click();
    await expect(reloadedToggle).toHaveAttribute("aria-checked", originalValue);
    await page.getByRole("button", { name: "Save archive settings" }).click();
    await expect(page.getByText("Archive settings saved.")).toBeVisible();
  });
});
