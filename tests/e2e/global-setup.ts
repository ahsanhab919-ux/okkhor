import { rmSync } from "node:fs";

import {
  authenticateMember,
  MEMBER_DEVICE_TOKEN,
  MEMBER_STORAGE_STATE_PATH,
} from "./support/member";

/**
 * Playwright global setup.
 *
 * When `MEMBER_DEVICE_TOKEN` is set (the `@member` suite), performs ONE `POST /api/auth/login`
 * up front and saves the authenticated `storageState` to `MEMBER_STORAGE_STATE_PATH` so every
 * parallel worker reuses the same session without tripping login rate limits (429).
 *
 * Specs that exercise sign-in or sign-out directly (`o-6-member-sign-in.spec.ts` and
 * `o-30-auth-lifecycle.spec.ts`) import plain `@playwright/test` and stay isolated from this
 * shared state.
 *
 * Public runs (no `MEMBER_DEVICE_TOKEN`) skip setup immediately.
 */
export default async function globalSetup() {
  if (!MEMBER_DEVICE_TOKEN) {
    return;
  }

  await authenticateMember(MEMBER_STORAGE_STATE_PATH);

  return async () => {
    rmSync(MEMBER_STORAGE_STATE_PATH, { force: true });
  };
}
