import { existsSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

import { test as base, expect, request } from "@playwright/test";

/**
 * Shared support for the member (signed-in) end-to-end flows — TestFarm cases O-6, O-8, O-9, O-10.
 *
 * WHY THIS EXISTS
 * ---------------------------------------------------------------------
 * Okkhor only returns `authenticated` from POST /api/auth/login when the browser presents a
 * device cookie (`okkhor_device`) whose sha256 hash already exists in `auth_devices`. A clean
 * Playwright profile receives `step_up_required` instead (an email/SMS challenge) — verified live
 * against https://qa.okkhor.io. The signed-in state is therefore gated behind *test data*, not an
 * application bug, so every member flow needs a trusted device first.
 *
 * Running the member suite (mints and revokes an ephemeral device per run):
 *
 *   npm run test:e2e:member
 *
 * The runner (`scripts/qa/e2e-member.mjs`) INSERTs the hashed token into `auth_devices`, exports
 * the raw token as `MEMBER_DEVICE_TOKEN`, runs `playwright test --grep @member --workers=4`, then
 * DELETEs the row — so the member suite is opt-in and leaves no device behind. Playwright's
 * `globalSetup` (`tests/e2e/global-setup.ts`) performs ONE login up front and writes the shared
 * `storageState` to `MEMBER_STORAGE_STATE_PATH`, so parallel workers reuse the session without
 * tripping POST /api/auth/login 429 rate limits. With no `MEMBER_DEVICE_TOKEN` the member specs
 * skip, keeping the default suite green.
 */
export const BASE_URL = process.env.OKKHOR_BASE_URL ?? "https://qa.okkhor.io";

export const MEMBER_EMAIL = process.env.MEMBER_EMAIL ?? "miriam.gault@demo.okkhor.io";
export const MEMBER_PASSWORD =
  process.env.MEMBER_PASSWORD ?? process.env.DEMO_SEED_PASSWORD ?? "OkkhorDemo2026";

/** The Playwright tag that marks a member spec, so the public run can exclude it. */
export const MEMBER_TAG = "@member";

/** Raw `okkhor_device` value whose sha256 hash is registered in `auth_devices`. */
export const MEMBER_DEVICE_TOKEN = process.env.MEMBER_DEVICE_TOKEN;

/** Shared Playwright `storageState` file populated once in `globalSetup`. */
export const MEMBER_STORAGE_STATE_PATH =
  process.env.MEMBER_STORAGE_STATE_PATH ?? "test-results/.auth/member.json";

export const MEMBER_SKIP_REASON =
  "Member flow needs a trusted device: run `npm run test:e2e:member` (mints an ephemeral device) " +
  "or set MEMBER_DEVICE_TOKEN (see scripts/qa/trust-device.mjs).";

/** Seeds the `okkhor_device` cookie the sign-in flow requires, before any navigation. */
export async function seedTrustedDevice(page: import("@playwright/test").Page): Promise<void> {
  if (!MEMBER_DEVICE_TOKEN) {
    throw new Error(MEMBER_SKIP_REASON);
  }

  await page.context().addCookies([
    { name: "okkhor_device", value: MEMBER_DEVICE_TOKEN, url: BASE_URL },
  ]);
}

/**
 * Signs in **once** over the API (trusted device + credentials) and writes the authenticated
 * Playwright `storageState` to `storageStatePath`. Sets the `Origin` and `sec-fetch-site` headers
 * the edge CSRF filter expects, mirroring `scripts/qa/verify-flows.mjs`.
 */
export async function authenticateMember(
  storageStatePath: string = MEMBER_STORAGE_STATE_PATH,
): Promise<void> {
  if (!MEMBER_DEVICE_TOKEN) {
    throw new Error(MEMBER_SKIP_REASON);
  }

  const api = await request.newContext({ baseURL: BASE_URL });

  try {
    const response = await api.post("/api/auth/login", {
      data: { email: MEMBER_EMAIL, password: MEMBER_PASSWORD },
      headers: {
        cookie: `okkhor_device=${MEMBER_DEVICE_TOKEN}`,
        origin: BASE_URL,
        "sec-fetch-site": "same-origin",
      },
    });
    const body = (await response.json()) as { status?: string };

    if (!response.ok() || body?.status !== "authenticated") {
      throw new Error(
        `member fixture: POST /api/auth/login returned status "${body?.status}" ` +
          `(HTTP ${response.status()}), not "authenticated" — the trusted device did not bypass step-up.`,
      );
    }

    mkdirSync(dirname(storageStatePath), { recursive: true });
    await api.storageState({ path: storageStatePath });
  } finally {
    await api.dispose();
  }
}

/**
 * Member `test`, extended to reuse the shared `storageState` minted once in `globalSetup`.
 *
 * Every parallel worker loads the same `okkhor_access`/`okkhor_refresh` cookies directly from disk
 * instead of issuing per-worker `POST /api/auth/login` requests. Use the plain `@playwright/test`
 * `test` for specs that exercise sign-in or sign-out directly (`o-6-member-sign-in.spec.ts`,
 * `o-30-auth-lifecycle.spec.ts`).
 */
export const test = base.extend({
  storageState: async ({ browserName }, provide) => {
    void browserName;

    if (!MEMBER_DEVICE_TOKEN) {
      throw new Error(MEMBER_SKIP_REASON);
    }

    if (!existsSync(MEMBER_STORAGE_STATE_PATH)) {
      await authenticateMember(MEMBER_STORAGE_STATE_PATH);
    }

    await provide(MEMBER_STORAGE_STATE_PATH);
  },
});

export { expect };
