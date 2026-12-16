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
import { POST as confirmPhone } from "@/app/api/auth/verify-phone/confirm/route";
import { DELETE as removePhone, POST as requestPhone } from "@/app/api/auth/verify-phone/route";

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

function deleteRequest(url: string, cookie?: string) {
  return withCookie(
    new NextRequest(url, {
      method: "DELETE",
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

const LEARNER = {
  email: "member@example.com",
  displayName: "Ahsan Habib",
  password: "Okkhor2026",
  locale: "bn-BD",
} as const;

/**
 * Register and return the access cookie. Sign-up is born proven (Netflix-shaped: no confirmation
 * code interrupts account creation), so the phone routes — which require a proven address — are
 * reachable straight from registration.
 */
async function registeredLearner() {
  const registered = await register(jsonRequest("http://localhost/api/auth/register", { ...LEARNER }));

  return String(registered.cookies.get(ACCESS_TOKEN_COOKIE)?.value);
}

/**
 * A member whose address is unproven. The stamp is cleared by *changing* the email — the only route
 * to the email gate now that registration is born proven.
 */
async function unverifiedLearner() {
  const registered = await register(jsonRequest("http://localhost/api/auth/register", { ...LEARNER }));
  const cookie = String(registered.cookies.get(ACCESS_TOKEN_COOKIE)?.value);

  await updateProfile(
    patchRequest("http://localhost/api/auth/profile", { email: "moved@example.com" }, `${ACCESS_TOKEN_COOKIE}=${cookie}`),
  );

  return cookie;
}

describe("phone verification routes", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetEphemeralStoreForTesting();
    resetLogNotificationChannelForTesting();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("sets a phone number, confirms the code, and stamps the verified stamp", async () => {
    const accessCookie = await registeredLearner();

    const sendResponse = await requestPhone(
      jsonRequest(
        "http://localhost/api/auth/verify-phone",
        { phoneNumber: "01712345678" },
        `${ACCESS_TOKEN_COOKIE}=${accessCookie}`,
      ),
    );

    expect(sendResponse.status).toBe(200);
    await expect(sendResponse.json()).resolves.toEqual({ sent: true });
    expect(getLastNotificationMessageForTesting()?.destination).toEqual({
      phoneNumber: "+8801712345678",
    });

    const code = lastDeliveredCode();
    const confirmResponse = await confirmPhone(
      jsonRequest(
        "http://localhost/api/auth/verify-phone/confirm",
        { code },
        `${ACCESS_TOKEN_COOKIE}=${accessCookie}`,
      ),
    );

    expect(confirmResponse.status).toBe(200);
    await expect(confirmResponse.json()).resolves.toMatchObject({
      user: { phoneNumber: "+8801712345678", phoneVerifiedAt: expect.any(String) },
    });
  });

  it("removes the phone number and the verified stamp", async () => {
    const accessCookie = await registeredLearner();

    await requestPhone(
      jsonRequest(
        "http://localhost/api/auth/verify-phone",
        { phoneNumber: "01712345678" },
        `${ACCESS_TOKEN_COOKIE}=${accessCookie}`,
      ),
    );
    await confirmPhone(
      jsonRequest(
        "http://localhost/api/auth/verify-phone/confirm",
        { code: lastDeliveredCode() },
        `${ACCESS_TOKEN_COOKIE}=${accessCookie}`,
      ),
    );

    const removeResponse = await removePhone(
      deleteRequest("http://localhost/api/auth/verify-phone", `${ACCESS_TOKEN_COOKIE}=${accessCookie}`),
    );

    expect(removeResponse.status).toBe(200);
    const payload = (await removeResponse.json()) as {
      user: { phoneNumber?: string; phoneVerifiedAt?: string };
    };
    expect(payload.user.phoneNumber).toBeUndefined();
    expect(payload.user.phoneVerifiedAt).toBeUndefined();
  });

  it("rejects a wrong phone code", async () => {
    const accessCookie = await registeredLearner();

    await requestPhone(
      jsonRequest(
        "http://localhost/api/auth/verify-phone",
        { phoneNumber: "01712345678" },
        `${ACCESS_TOKEN_COOKIE}=${accessCookie}`,
      ),
    );

    const response = await confirmPhone(
      jsonRequest(
        "http://localhost/api/auth/verify-phone/confirm",
        { code: "000000" },
        `${ACCESS_TOKEN_COOKIE}=${accessCookie}`,
      ),
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({
      error: { code: "AUTH_VERIFICATION_INVALID" },
    });
  });

  it("refuses the phone routes for an unverified member", async () => {
    const unverifiedCookie = await unverifiedLearner();

    const response = await requestPhone(
      jsonRequest(
        "http://localhost/api/auth/verify-phone",
        { phoneNumber: "01712345678" },
        `${ACCESS_TOKEN_COOKIE}=${unverifiedCookie}`,
      ),
    );

    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toMatchObject({
      error: { code: "AUTH_EMAIL_UNVERIFIED" },
    });
  });
});
