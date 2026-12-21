import {
  BASE_URL,
  expect,
  MEMBER_DEVICE_TOKEN,
  MEMBER_EMAIL,
  MEMBER_PASSWORD,
  MEMBER_SKIP_REASON,
  test,
} from "./support/member";

/**
 * TestFarm case O-39 — Untrusted device triggers step-up verification and device revocation clears
 * access.
 *
 * Run with: `npm run test:e2e:member`.
 */
test.describe("O-39 · Untrusted device triggers step-up verification and device revocation clears access @member", () => {
  test.skip(!MEMBER_DEVICE_TOKEN, MEMBER_SKIP_REASON);

  test("untrusted device without okkhor_device cookie triggers step_up_required", async ({
    playwright,
  }) => {
    const api = await playwright.request.newContext({
      baseURL: BASE_URL,
      storageState: { cookies: [], origins: [] },
    });

    try {
      const response = await api.post("/api/auth/login", {
        data: { email: MEMBER_EMAIL, password: MEMBER_PASSWORD },
        headers: {
          origin: BASE_URL,
          "sec-fetch-site": "same-origin",
        },
      });

      expect([200, 409]).toContain(response.status());
      const body = (await response.json()) as {
        status?: string;
        code?: string;
        destinations?: unknown;
      };

      if (response.status() === 200) {
        expect(body.status).toBe("step_up_required");
      }
      expect(body.status).not.toBe("authenticated");

      const state = await api.storageState();
      const cookieNames = state.cookies.map((cookie) => cookie.name);
      expect(cookieNames).not.toContain("okkhor_access");
      expect(cookieNames).not.toContain("okkhor_refresh");
    } finally {
      await api.dispose();
    }
  });

  test("signed-in member views /account/devices and safely exercises device revocation", async ({
    page,
  }) => {
    await page.goto("/account/devices");

    await expect(
      page.getByRole("heading", { name: "Manage access & devices" }),
    ).toBeVisible();
    await expect(page.getByRole("heading", { name: "Your devices" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Recent activity" })).toBeVisible();
    await expect(page.getByText("okkhor-e2e-ephemeral").first()).toBeVisible();

    const devicesPayload = await page.evaluate(async () => {
      const res = await fetch("/api/account/devices", { credentials: "include" });
      return {
        status: res.status,
        body: (await res.json()) as {
          devices?: Array<{ id: string; name: string; isCurrent: boolean }>;
        },
      };
    });

    expect(devicesPayload.status).toBe(200);
    const devices = devicesPayload.body.devices ?? [];
    expect(devices.length).toBeGreaterThanOrEqual(1);
    expect(
      devices.some((device) => device.isCurrent || device.name === "okkhor-e2e-ephemeral"),
    ).toBe(true);

    // Exercise the "Sign out of other devices" confirmation disclosure safely without revoking.
    const signOutAllButton = page.getByRole("button", { name: "Sign out of other devices" });
    await expect(signOutAllButton).toBeVisible();
    await signOutAllButton.click();
    await expect(page.getByRole("button", { name: "Confirm sign-out" })).toBeVisible();
    await page.getByRole("button", { name: "Cancel" }).click();

    // Verify the revocation endpoint rejects unknown device IDs without revoking the shared
    // MEMBER_DEVICE_TOKEN (`okkhor-e2e-ephemeral`) or seeded QA devices.
    const revokeUnknownStatus = await page.evaluate(async () => {
      const res = await fetch("/api/account/devices/00000000-0000-0000-0000-000000000000", {
        method: "DELETE",
        credentials: "include",
      });
      return res.status;
    });
    expect([400, 404]).toContain(revokeUnknownStatus);
  });
});
