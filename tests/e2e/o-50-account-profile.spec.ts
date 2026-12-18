import {
  MEMBER_DEVICE_TOKEN,
  MEMBER_SKIP_REASON,
  expect,
  test,
} from "./support/member";

/**
 * TestFarm case O-50 — Member manages household/study profiles and preferred devices on
 * `/account/profile`.
 *
 * Run with: `npm run test:e2e:member`.
 */
test.describe("O-50 · Member manages household/study profiles and devices on /account/profile @member", () => {
  test.skip(!MEMBER_DEVICE_TOKEN, MEMBER_SKIP_REASON);

  test("creates a sub-profile with device selection, verifies card and badges, then deletes it", async ({
    page,
  }) => {
    await page.goto("/account/profile");

    const panel = page.getByRole("region", { name: "Household & study profiles" });
    await expect(panel).toBeVisible();
    await expect(
      panel.getByRole("heading", { name: "Who will be watching Okkhor?" }),
    ).toBeVisible();

    const profileName = `Study E2E ${Date.now().toString().slice(-6)}`;

    await panel.getByLabel("Add a profile").fill(profileName);

    const tvCheckbox = panel.getByLabel("TV");
    if (!(await tvCheckbox.isChecked())) {
      await tvCheckbox.check();
    }
    await expect(tvCheckbox).toBeChecked();

    await panel.getByRole("button", { name: "Add Profile" }).click();

    await expect(panel.getByText(`Added profile "${profileName}".`)).toBeVisible();

    const removeButton = panel.getByRole("button", { name: `Remove profile ${profileName}` });
    await expect(removeButton).toBeVisible();

    await expect(panel.getByText(profileName, { exact: true })).toBeVisible();
    await expect(panel.getByText("Mobile · Desktop · Web · TV").last()).toBeVisible();

    await removeButton.click();

    await expect(panel.getByText("Profile removed.")).toBeVisible();
    await expect(removeButton).toBeHidden();
    await expect(panel.getByText(profileName, { exact: true })).toBeHidden();
  });
});
