import { test as base, expect } from "@playwright/test";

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
 * the raw token as `MEMBER_DEVICE_TOKEN`, runs `playwright test --grep @member`, then DELETEs the
 * row — so the member suite is opt-in and leaves no device behind. With no `MEMBER_DEVICE_TOKEN`
 * the member specs skip, keeping the default suite green.
 */
export const BASE_URL = process.env.OKKHOR_BASE_URL ?? "https://qa.okkhor.io";

export const MEMBER_EMAIL = process.env.MEMBER_EMAIL ?? "miriam.gault@demo.okkhor.io";
export const MEMBER_PASSWORD =
  process.env.MEMBER_PASSWORD ?? process.env.DEMO_SEED_PASSWORD ?? "OkkhorDemo2026";

/** The Playwright tag that marks a member spec, so the public run can exclude it. */
export const MEMBER_TAG = "@member";

/** Raw `okkhor_device` value whose sha256 hash is registered in `auth_devices`. */
export const MEMBER_DEVICE_TOKEN = process.env.MEMBER_DEVICE_TOKEN;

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

/** The serialized cookie shape `APIRequestContext.storageState()` returns. */
type SerializedCookie = {
  name: string;
  value: string;
  domain: string;
  path: string;
  expires: number;
  httpOnly: boolean;
  secure: boolean;
  sameSite: "Strict" | "Lax" | "None";
};

/**
 * Member `test`, extended with an auto-seeded session.
 *
 * A worker-scoped fixture signs in **once per worker** over the API (trusted device + credentials)
 * and hands the minted `okkhor_access`/`okkhor_refresh` cookies to every test in that worker, so a
 * member spec starts authenticated without driving the sign-in form. The API call sets the `Origin`
 * and `sec-fetch-site` headers the edge CSRF filter expects, mirroring `scripts/qa/verify-flows.mjs`.
 *
 * Use the plain `@playwright/test` `test` for specs that exercise sign-in itself (O-6).
 */
type WorkerFixtures = { memberSessionCookies: SerializedCookie[] };

export const test = base.extend<{ memberAuthenticated: void }, WorkerFixtures>({
  memberSessionCookies: [
    async ({ playwright }, use) => {
      if (!MEMBER_DEVICE_TOKEN) {
        throw new Error(MEMBER_SKIP_REASON);
      }

      const api = await playwright.request.newContext({ baseURL: BASE_URL });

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

        if (body?.status !== "authenticated") {
          throw new Error(
            `member fixture: POST /api/auth/login returned status "${body?.status}" ` +
              `(HTTP ${response.status()}), not "authenticated" — the trusted device did not bypass step-up.`,
          );
        }

        const state = await api.storageState();

        await use(state.cookies as SerializedCookie[]);
      } finally {
        await api.dispose();
      }
    },
    { scope: "worker" },
  ],

  // Auto fixture: copy the worker's session cookies onto every page context before the test body.
  memberAuthenticated: [
    async ({ page, memberSessionCookies }, use) => {
      await page.context().addCookies(memberSessionCookies);
      await use();
    },
    { auto: true },
  ],
});

export { expect };
