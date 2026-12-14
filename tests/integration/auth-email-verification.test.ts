import { NextRequest } from "next/server";
import { vi } from "vitest";

import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import { resetEphemeralStoreForTesting } from "@/src/modules/platform/infrastructure/ephemeral-store";
import {
  getLastNotificationMessageForTesting,
  resetLogNotificationChannelForTesting,
} from "@/src/modules/platform/infrastructure/log-notification-channel";

import { PATCH as updateProfile } from "@/app/api/auth/profile/route";
import { POST as register } from "@/app/api/auth/register/route";
import { GET as session } from "@/app/api/auth/session/route";
import { POST as confirmVerification } from "@/app/api/auth/verify-email/confirm/route";
import { POST as requestVerification } from "@/app/api/auth/verify-email/route";

function withCookie(request: NextRequest, cookie?: string) {
  if (cookie) {
    const [name, value] = cookie.split("=");
    request.cookies.set(name, value);
  }

  return request;
}

function jsonRequest(url: string, body: unknown, cookie?: string) {
  return withCookie(
    new NextRequest(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    }),
    cookie,
  );
}

function patchRequest(url: string, body: unknown, cookie?: string) {
  return withCookie(
    new NextRequest(url, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    }),
    cookie,
  );
}

function lastDeliveredCode(): string {
  const body = getLastNotificationMessageForTesting()?.body ?? "";
  const match = body.match(/\b\d{6}\b/);

  if (!match) {
    throw new Error("No verification code was delivered.");
  }

  return match[0];
}

async function registerLearner() {
  const response = await register(
    jsonRequest("http://localhost/api/auth/register", {
      email: "member@example.com",
      displayName: "Ahsan Habib",
      password: "Okkhor2026",
      locale: "bn-BD",
    }),
  );

  const accessCookie = String(response.cookies.get(ACCESS_TOKEN_COOKIE)?.value);

  return { response, accessCookie };
}

/**
 * Register, then *change* the address. Sign-up is born proven — Netflix-shaped, no confirmation code
 * interrupts account creation — so the only way a member reaches the email gate is by editing their
 * email: `updateProfile` clears the stamp and delivers a fresh code.
 */
async function registerUnverified(email = "moved@example.com") {
  const { response, accessCookie } = await registerLearner();

  await updateProfile(
    patchRequest("http://localhost/api/auth/profile", { email }, `${ACCESS_TOKEN_COOKIE}=${accessCookie}`),
  );

  return { response, accessCookie, email };
}

describe("email verification routes", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetEphemeralStoreForTesting();
    resetLogNotificationChannelForTesting();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("registers email-first and lets the member read their own session", async () => {
    const { response, accessCookie } = await registerLearner();

    expect(response.status).toBe(200);

    const sessionRequest = new NextRequest("http://localhost/api/auth/session");
    sessionRequest.cookies.set(ACCESS_TOKEN_COOKIE, accessCookie);
    const sessionResponse = await session(sessionRequest);
    const payload = (await sessionResponse.json()) as { user: { email: string } };

    expect(sessionResponse.status).toBe(200);
    expect(payload.user.email).toBe("member@example.com");
  });

  it("refuses a gated action for an unverified member", async () => {
    const { accessCookie } = await registerUnverified();

    const response = await updateProfile(
      patchRequest("http://localhost/api/auth/profile", { displayName: "New Name" }, `${ACCESS_TOKEN_COOKIE}=${accessCookie}`),
    );

    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toMatchObject({ error: { code: "AUTH_EMAIL_UNVERIFIED" } });
  });

  it("re-sends the verification code", async () => {
    const { accessCookie } = await registerUnverified();

    const response = await requestVerification(
      jsonRequest("http://localhost/api/auth/verify-email", {}, `${ACCESS_TOKEN_COOKIE}=${accessCookie}`),
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ sent: true });
  });

  it("confirms the code, re-mints cookies, and opens the gate", async () => {
    const { accessCookie } = await registerUnverified();
    const code = lastDeliveredCode();

    const response = await confirmVerification(
      jsonRequest("http://localhost/api/auth/verify-email/confirm", { code }, `${ACCESS_TOKEN_COOKIE}=${accessCookie}`),
    );

    expect(response.status).toBe(200);

    const accessAfter = response.cookies.get(ACCESS_TOKEN_COOKIE)?.value;
    expect(accessAfter).toBeTruthy();

    const profileResponse = await updateProfile(
      patchRequest("http://localhost/api/auth/profile", { displayName: "New Name" }, `${ACCESS_TOKEN_COOKIE}=${String(accessAfter)}`),
    );

    expect(profileResponse.status).toBe(200);
  });

  it("rejects a wrong verification code", async () => {
    const { accessCookie } = await registerUnverified();

    const response = await confirmVerification(
      jsonRequest("http://localhost/api/auth/verify-email/confirm", { code: "000000" }, `${ACCESS_TOKEN_COOKIE}=${accessCookie}`),
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ error: { code: "AUTH_VERIFICATION_INVALID" } });
  });
});
