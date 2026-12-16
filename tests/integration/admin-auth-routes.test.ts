// @vitest-environment node
import { NextRequest } from "next/server";
import { vi } from "vitest";

import {
  ACCESS_TOKEN_COOKIE,
  ADMIN_TOTP_TOKEN_COOKIE,
  REFRESH_TOKEN_COOKIE,
} from "@/src/modules/identity/domain/auth-config";
import { provisionUser, refreshUserSession } from "@/src/modules/identity/application/auth-service";
import { hashDeviceId } from "@/src/modules/identity/domain/auth-devices";
import { generateTotpCode } from "@/src/modules/identity/domain/totp";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import {
  getStaffScopeRepository,
  resetStaffScopeRepositoryForTesting,
} from "@/src/modules/identity/infrastructure/staff-scope-repository";
import { resetEphemeralStoreForTesting } from "@/src/modules/platform/infrastructure/ephemeral-store";
import { resetLogNotificationChannelForTesting } from "@/src/modules/platform/infrastructure/log-notification-channel";

import { POST as confirmTotp } from "@/app/api/auth/admin/totp/route";
import { POST as confirmEnrolment } from "@/app/api/auth/admin/totp/enroll/route";
import { POST as redeemRecovery } from "@/app/api/auth/admin/recovery/route";
import { GET as readAudit } from "@/app/api/admin/audit/route";
import { POST as login } from "@/app/api/auth/login/route";

const ADMIN_EMAIL = "admin@example.com";
const ADMIN_PASSWORD = "Okkhor2026";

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

function getRequest(url: string, cookies: Record<string, string> = {}) {
  const request = new NextRequest(url, { method: "GET" });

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

/** Provisions an admin and returns the enrolment secret plus the `admin_totp` handle. */
async function beginEnrolment() {
  const loginResponse = await login(
    jsonRequest("http://localhost/api/auth/login", {
      email: ADMIN_EMAIL,
      password: ADMIN_PASSWORD,
      portal: "admin",
    }),
  );
  const payload = (await loginResponse.json()) as { status: string; secret: string };

  return {
    secret: payload.secret,
    adminToken: String(cookieValue(loginResponse, ADMIN_TOTP_TOKEN_COOKIE)),
  };
}

describe("admin auth routes", () => {
  beforeEach(async () => {
    resetAuthStoreForTesting();
    resetEphemeralStoreForTesting();
    resetLogNotificationChannelForTesting();
    resetStaffScopeRepositoryForTesting();

    await provisionUser({
      email: ADMIN_EMAIL,
      displayName: "Root Admin",
      password: ADMIN_PASSWORD,
      locale: "en",
      roles: [],
      accountKind: "staff",
      staffTier: "admin",
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.useRealTimers();
  });

  it("enrols an admin and returns ten recovery codes on a valid authenticator code", async () => {
    const { secret, adminToken } = await beginEnrolment();

    const response = await confirmEnrolment(
      jsonRequest(
        "http://localhost/api/auth/admin/totp/enroll",
        { code: generateTotpCode(secret) },
        { [ADMIN_TOTP_TOKEN_COOKIE]: adminToken },
      ),
    );
    const payload = (await response.json()) as { status: string; recoveryCodes: string[] };

    expect(response.status).toBe(200);
    expect(payload.status).toBe("authenticated");
    expect(payload.recoveryCodes).toHaveLength(10);
    expect(cookieValue(response, ACCESS_TOKEN_COOKIE)).toBeTruthy();
    expect(cookieValue(response, REFRESH_TOKEN_COOKIE)).toBeTruthy();
    expect(cookieValue(response, ADMIN_TOTP_TOKEN_COOKIE)).toBe("");
  });

  it("confirms a signed-in admin's authenticator code", async () => {
    // Freeze `Date` before enrolment so the step it spends is deterministic, then advance one period:
    // enrolment spends the code it verified, so the challenge needs the next step's code.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-06-01T00:00:00.000Z"));

    const { secret, adminToken } = await beginEnrolment();
    await confirmEnrolment(
      jsonRequest(
        "http://localhost/api/auth/admin/totp/enroll",
        { code: generateTotpCode(secret) },
        { [ADMIN_TOTP_TOKEN_COOKIE]: adminToken },
      ),
    );

    vi.setSystemTime(new Date("2026-06-01T00:00:30.000Z"));

    // A confirmed admin has no enrolment secret; the same authenticator secret now drives the
    // challenge.
    const challenge = await beginEnrolment();
    const response = await confirmTotp(
      jsonRequest(
        "http://localhost/api/auth/admin/totp",
        { code: generateTotpCode(secret) },
        { [ADMIN_TOTP_TOKEN_COOKIE]: challenge.adminToken },
      ),
    );

    expect(response.status).toBe(200);
    expect(cookieValue(response, ACCESS_TOKEN_COOKIE)).toBeTruthy();
    expect(cookieValue(response, ADMIN_TOTP_TOKEN_COOKIE)).toBe("");
  });

  it("redeems a recovery code once", async () => {
    const { secret, adminToken } = await beginEnrolment();
    const enrolResponse = await confirmEnrolment(
      jsonRequest(
        "http://localhost/api/auth/admin/totp/enroll",
        { code: generateTotpCode(secret) },
        { [ADMIN_TOTP_TOKEN_COOKIE]: adminToken },
      ),
    );
    const { recoveryCodes } = (await enrolResponse.json()) as { recoveryCodes: string[] };

    const challenge = await beginEnrolment();
    const response = await redeemRecovery(
      jsonRequest(
        "http://localhost/api/auth/admin/recovery",
        { code: recoveryCodes[0] },
        { [ADMIN_TOTP_TOKEN_COOKIE]: challenge.adminToken },
      ),
    );

    expect(response.status).toBe(200);
    expect(cookieValue(response, ACCESS_TOKEN_COOKIE)).toBeTruthy();
  });

  it("burns the handle after five failed authenticator codes", async () => {
    const { secret, adminToken } = await beginEnrolment();
    await confirmEnrolment(
      jsonRequest(
        "http://localhost/api/auth/admin/totp/enroll",
        { code: generateTotpCode(secret) },
        { [ADMIN_TOTP_TOKEN_COOKIE]: adminToken },
      ),
    );

    const challenge = await beginEnrolment();

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const response = await confirmTotp(
        jsonRequest(
          "http://localhost/api/auth/admin/totp",
          { code: "000000" },
          { [ADMIN_TOTP_TOKEN_COOKIE]: challenge.adminToken },
        ),
      );
      const payload = (await response.json()) as { error: { code: string } };

      expect(response.status).toBe(400);
      expect(payload.error.code).toBe("AUTH_VERIFICATION_INVALID");

      if (attempt === 4) {
        expect(cookieValue(response, ADMIN_TOTP_TOKEN_COOKIE)).toBe("");
      }
    }
  });

  it("refuses a burned handle even when a correct code is later presented", async () => {
    const { secret, adminToken } = await beginEnrolment();
    await confirmEnrolment(
      jsonRequest(
        "http://localhost/api/auth/admin/totp/enroll",
        { code: generateTotpCode(secret) },
        { [ADMIN_TOTP_TOKEN_COOKIE]: adminToken },
      ),
    );

    const challenge = await beginEnrolment();

    for (let attempt = 0; attempt < 5; attempt += 1) {
      await confirmTotp(
        jsonRequest(
          "http://localhost/api/auth/admin/totp",
          { code: "000000" },
          { [ADMIN_TOTP_TOKEN_COOKIE]: challenge.adminToken },
        ),
      );
    }

    // Clearing the response cookie is not enough: a client that retained the handle and now presents
    // the *correct* code must still be refused, because the handle itself is burned server-side.
    const response = await confirmTotp(
      jsonRequest(
        "http://localhost/api/auth/admin/totp",
        { code: generateTotpCode(secret) },
        { [ADMIN_TOTP_TOKEN_COOKIE]: challenge.adminToken },
      ),
    );
    const payload = (await response.json()) as { error: { code: string } };

    expect(response.status).toBe(401);
    expect(payload.error.code).toBe("AUTH_VERIFICATION_INVALID");
    expect(cookieValue(response, ACCESS_TOKEN_COOKIE)).toBeUndefined();
  });

  it("rejects a confirm with no admin handle", async () => {
    const response = await confirmTotp(
      jsonRequest("http://localhost/api/auth/admin/totp", { code: "123456" }),
    );
    const payload = (await response.json()) as { error: { code: string } };

    expect(response.status).toBe(401);
    expect(payload.error.code).toBe("AUTH_UNAUTHORIZED");
  });

  it("gates the audit read: 401 unauthenticated, 403 for a member, 200 for an admin", async () => {
    const anonymous = await readAudit(getRequest("http://localhost/api/admin/audit"));
    expect(anonymous.status).toBe(401);

    const member = await provisionUser({
      email: "member@example.com",
      displayName: "Member",
      password: ADMIN_PASSWORD,
      locale: "en",
      roles: ["learner"],
    });
    const forbidden = await readAudit(
      getRequest("http://localhost/api/admin/audit", {
        [ACCESS_TOKEN_COOKIE]: member.tokens.accessToken,
      }),
    );
    expect(forbidden.status).toBe(403);

    const admin = await provisionUser({
      email: "root@example.com",
      displayName: "Root",
      password: ADMIN_PASSWORD,
      locale: "en",
      roles: [],
      accountKind: "staff",
      staffTier: "admin",
    });
    // The audit read is `hasScope(claims, "audit-viewer")` (Task 15), and `provisionUser` mints the
    // token before the grant row exists — so grant, then re-mint the session through refresh.
    await getStaffScopeRepository().grantScope({
      userId: admin.user.id,
      scope: "audit-viewer",
      grantedBy: admin.user.id,
    });
    const refreshed = await refreshUserSession(admin.tokens.refreshToken, {
      deviceHash: hashDeviceId(admin.deviceToken!),
    });
    const allowed = await readAudit(
      getRequest("http://localhost/api/admin/audit", {
        [ACCESS_TOKEN_COOKIE]: refreshed.tokens.accessToken,
      }),
    );
    const payload = (await allowed.json()) as { entries: unknown[] };

    expect(allowed.status).toBe(200);
    expect(Array.isArray(payload.entries)).toBe(true);
  });
});
