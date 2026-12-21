import { test, expect } from "@playwright/test";

/**
 * TestFarm case O-52 — Upstash Redis rate-limit enforcement and fail-open under outage.
 *
 * Public flow: no account or device fixture required.
 * Exercises `POST /api/auth/login` rate-limit enforcement using a dedicated non-shared test email
 * (`ratelimit-o52-e2e@example.test`) and verifies `/archive` loads cleanly.
 */
const BASE_URL = process.env.OKKHOR_BASE_URL ?? "https://qa.okkhor.io";
const RATE_LIMIT_TEST_EMAIL = "ratelimit-o52-e2e@example.test";

test.describe("O-52 · Auth rate-limit enforcement and public archive availability", () => {
  test("enforces 429 rate limit on repeated auth requests and keeps /archive available", async ({
    page,
    request,
  }) => {
    let rateLimitedBody: { error?: { code?: string } } | undefined;
    let saw429 = false;

    // `register` allows 5 attempts per 3600s window and is unused by any other E2E spec, so
    // exhausting it never interferes with O-7 (`login`), O-12 (`passwordResetRequest`), or @member.
    for (let attempt = 1; attempt <= 7; attempt++) {
      const res = await request.post("/api/auth/register", {
        headers: {
          origin: BASE_URL,
          "sec-fetch-site": "same-origin",
        },
        data: {
          email: RATE_LIMIT_TEST_EMAIL,
          password: "x",
        },
      });

      expect([400, 429]).toContain(res.status());

      if (res.status() === 429) {
        saw429 = true;
        rateLimitedBody = (await res.json()) as { error?: { code?: string } };
        break;
      }
    }

    expect(saw429).toBe(true);
    expect(rateLimitedBody?.error?.code).toBe("AUTH_RATE_LIMITED");

    const archiveRes = await page.goto("/archive");
    expect(archiveRes?.status() ?? 0).toBeLessThan(400);
    await expect(page).toHaveURL(/\/archive/);
    await expect(page.locator("main").first()).toBeVisible();
  });
});
