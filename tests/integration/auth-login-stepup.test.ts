// @vitest-environment node
import { NextRequest } from "next/server";
import { vi } from "vitest";

import {
  ACCESS_TOKEN_COOKIE,
  ADMIN_TOTP_TOKEN_COOKIE,
  DEVICE_TOKEN_COOKIE,
  REFRESH_TOKEN_COOKIE,
  STEPUP_TOKEN_COOKIE,
} from "@/src/modules/identity/domain/auth-config";
import { provisionUser } from "@/src/modules/identity/application/auth-service";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import { resetEphemeralStoreForTesting } from "@/src/modules/platform/infrastructure/ephemeral-store";
import {
  getLastNotificationMessageForTesting,
  resetLogNotificationChannelForTesting,
} from "@/src/modules/platform/infrastructure/log-notification-channel";

import { POST as login } from "@/app/api/auth/login/route";
import { POST as confirmStepUp } from "@/app/api/auth/login/step-up/route";
import { POST as requestStepUp } from "@/app/api/auth/login/step-up/request/route";
import { PATCH as updateProfile } from "@/app/api/auth/profile/route";
import { POST as register } from "@/app/api/auth/register/route";

const MEMBER_EMAIL = "member@example.com";
const MEMBER_PASSWORD = "Okkhor2026";

function jsonRequest(url: string, body: unknown, cookies: Record<string, string> = {}) {
  const request = new NextRequest(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  for (const [name, value] of Object.entries(cookies)) {
    request.cookies.set(name, value);
  }

  return request;
}

function patchRequest(url: string, body: unknown, cookies: Record<string, string> = {}) {
  const request = new NextRequest(url, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  for (const [name, value] of Object.entries(cookies)) {
    request.cookies.set(name, value);
  }

  return request;
}

function cookieValue(
  response: { cookies: { get: (name: string) => { value: string } | undefined } },
  name: string,
) {
  return response.cookies.get(name)?.value;
}

function registerBody() {
  return {
    email: MEMBER_EMAIL,
    displayName: "Ahsan Habib",
    password: MEMBER_PASSWORD,
    locale: "bn-BD",
  };
}

function loginBody() {
  return { email: MEMBER_EMAIL, password: MEMBER_PASSWORD };
}

function codeFromNotification() {
  return /(\d{6})/.exec(getLastNotificationMessageForTesting()?.body ?? "")?.[1] ?? "";
}

/**
 * A verified member. `provisionUser` stamps the address proven at creation — the same state
 * self-service registration now reaches (Netflix-shaped sign-up asks for no confirmation code) — so
 * a step-up subject needs no separate verification step.
 */
async function provisionMember() {
  await provisionUser({
    email: MEMBER_EMAIL,
    displayName: "Ahsan Habib",
    password: MEMBER_PASSWORD,
    locale: "bn-BD",
    roles: ["learner"],
  });
}

describe("login step-up routes", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetEphemeralStoreForTesting();
    resetLogNotificationChannelForTesting();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("routes a member with an unproven address to the email-verification branch", async () => {
    const registered = await register(jsonRequest("http://localhost/api/auth/register", registerBody()));
    const accessCookie = String(cookieValue(registered, ACCESS_TOKEN_COOKIE));

    // Sign-up is born proven, so the address is *changed* to reach the gate (2b §6.5).
    await updateProfile(
      patchRequest("http://localhost/api/auth/profile", { email: "moved@example.com" }, {
        [ACCESS_TOKEN_COOKIE]: accessCookie,
      }),
    );

    const response = await login(
      jsonRequest("http://localhost/api/auth/login", { email: "moved@example.com", password: MEMBER_PASSWORD }),
    );
    const payload = (await response.json()) as { status: string };

    expect(response.status).toBe(200);
    expect(payload.status).toBe("email_unverified");
    // The session is minted so the verification screen and its resend endpoint have an actor, but no
    // device-step-up handle is issued: the wall is the address, not the device (2b §6.5).
    expect(cookieValue(response, ACCESS_TOKEN_COOKIE)).toBeTruthy();
    expect(cookieValue(response, REFRESH_TOKEN_COOKIE)).toBeTruthy();
    expect(cookieValue(response, STEPUP_TOKEN_COOKIE)).toBeFalsy();
  });

  it("steps up an unknown device, then trusts that device on the next sign-in", async () => {
    await provisionMember();

    const loginResponse = await login(
      jsonRequest("http://localhost/api/auth/login", loginBody()),
    );
    const loginPayload = (await loginResponse.json()) as {
      status: string;
      destinations: { email: string; phoneNumber?: string };
    };

    expect(loginResponse.status).toBe(200);
    expect(loginPayload.status).toBe("step_up_required");
    expect(loginPayload.destinations.email).toBe("m•••@example.com");
    expect(cookieValue(loginResponse, REFRESH_TOKEN_COOKIE)).toBeFalsy();
    expect(cookieValue(loginResponse, STEPUP_TOKEN_COOKIE)).toBeTruthy();

    const stepUpCookie = String(cookieValue(loginResponse, STEPUP_TOKEN_COOKIE));
    const confirmResponse = await confirmStepUp(
      jsonRequest(
        "http://localhost/api/auth/login/step-up",
        { code: codeFromNotification() },
        { [STEPUP_TOKEN_COOKIE]: stepUpCookie },
      ),
    );

    expect(confirmResponse.status).toBe(200);
    expect(cookieValue(confirmResponse, ACCESS_TOKEN_COOKIE)).toBeTruthy();
    expect(cookieValue(confirmResponse, REFRESH_TOKEN_COOKIE)).toBeTruthy();
    expect(cookieValue(confirmResponse, STEPUP_TOKEN_COOKIE)).toBe("");

    const trustedDevice = String(cookieValue(confirmResponse, DEVICE_TOKEN_COOKIE));
    expect(trustedDevice).toBeTruthy();

    const secondLogin = await login(
      jsonRequest(
        "http://localhost/api/auth/login",
        loginBody(),
        { [DEVICE_TOKEN_COOKIE]: trustedDevice },
      ),
    );
    const secondPayload = (await secondLogin.json()) as { status: string };

    expect(secondPayload.status).toBe("authenticated");
    expect(cookieValue(secondLogin, REFRESH_TOKEN_COOKIE)).toBeTruthy();
  });

  it("resends a fresh code through the step-up request endpoint", async () => {
    await provisionMember();
    const loginResponse = await login(
      jsonRequest("http://localhost/api/auth/login", loginBody()),
    );
    const stepUpCookie = String(cookieValue(loginResponse, STEPUP_TOKEN_COOKIE));

    const resendResponse = await requestStepUp(
      jsonRequest(
        "http://localhost/api/auth/login/step-up/request",
        {},
        { [STEPUP_TOKEN_COOKIE]: stepUpCookie },
      ),
    );
    const resendPayload = (await resendResponse.json()) as { sent: boolean };

    expect(resendResponse.status).toBe(200);
    expect(resendPayload.sent).toBe(true);
    expect(codeFromNotification()).toMatch(/^\d{6}$/);
  });

  it("routes an admin to TOTP enrolment instead of email step-up, even on a trusted device", async () => {
    const admin = await provisionUser({
      email: "admin@example.com",
      displayName: "Admin",
      password: MEMBER_PASSWORD,
      locale: "bn-BD",
      roles: [],
      accountKind: "staff",
      staffTier: "admin",
    });

    const adminLogin = await login(
      jsonRequest(
        "http://localhost/api/auth/login",
        { email: "admin@example.com", password: MEMBER_PASSWORD, portal: "admin" },
        { [DEVICE_TOKEN_COOKIE]: String(admin.deviceToken) },
      ),
    );
    const payload = (await adminLogin.json()) as { status: string; secret?: string };

    expect(payload.status).toBe("totp_enroll_required");
    expect(payload.secret).toBeTruthy();
    expect(cookieValue(adminLogin, ACCESS_TOKEN_COOKIE)).toBeFalsy();
    expect(cookieValue(adminLogin, ADMIN_TOTP_TOKEN_COOKIE)).toBeTruthy();
    expect(cookieValue(adminLogin, STEPUP_TOKEN_COOKIE)).toBeFalsy();
  });

  it("rejects a wrong code and burns the handle after five failed confirms", async () => {
    await provisionMember();
    const loginResponse = await login(
      jsonRequest("http://localhost/api/auth/login", loginBody()),
    );
    const stepUpCookie = String(cookieValue(loginResponse, STEPUP_TOKEN_COOKIE));

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const response = await confirmStepUp(
        jsonRequest(
          "http://localhost/api/auth/login/step-up",
          { code: "000000" },
          { [STEPUP_TOKEN_COOKIE]: stepUpCookie },
        ),
      );
      const payload = (await response.json()) as { error: { code: string } };

      expect(response.status).toBe(400);
      expect(payload.error.code).toBe("AUTH_VERIFICATION_INVALID");

      if (attempt === 4) {
        expect(cookieValue(response, STEPUP_TOKEN_COOKIE)).toBe("");
      }
    }
  });

  it("rejects a confirm with no step-up handle", async () => {
    const response = await confirmStepUp(
      jsonRequest("http://localhost/api/auth/login/step-up", { code: "123456" }),
    );
    const payload = (await response.json()) as { error: { code: string } };

    expect(response.status).toBe(401);
    expect(payload.error.code).toBe("AUTH_UNAUTHORIZED");
  });
});
