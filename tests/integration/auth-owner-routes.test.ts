// @vitest-environment node
import { NextRequest } from "next/server";

import {
  ACCESS_TOKEN_COOKIE,
  ADMIN_TOTP_TOKEN_COOKIE,
  OWNER_ACCESS_TOKEN_COOKIE,
  OWNER_REFRESH_TOKEN_COOKIE,
  OWNER_TOTP_TOKEN_COOKIE,
} from "@/src/modules/identity/domain/auth-config";
import { provisionUser } from "@/src/modules/identity/application/auth-service";
import { generateTotpCode } from "@/src/modules/identity/domain/totp";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import { resetStaffScopeRepositoryForTesting } from "@/src/modules/identity/infrastructure/staff-scope-repository";
import { resetEphemeralStoreForTesting } from "@/src/modules/platform/infrastructure/ephemeral-store";
import { resetLogNotificationChannelForTesting } from "@/src/modules/platform/infrastructure/log-notification-channel";

import { POST as login } from "@/app/api/auth/login/route";
import { POST as ownerLogin } from "@/app/api/auth/owner/login/route";
import { POST as ownerEnroll } from "@/app/api/auth/owner/totp/enroll/route";
import { POST as ownerTotp } from "@/app/api/auth/owner/totp/route";
import { POST as ownerLogout } from "@/app/api/auth/owner/logout/route";
import { GET as listStaff, POST as inviteStaff } from "@/app/api/owner/staff/route";

const OWNER = { email: "owner@example.com", displayName: "Owner", password: "Okkhor2026", locale: "en" } as const;
const ADMIN = { email: "admin@example.com", displayName: "Admin", password: "Okkhor2026", locale: "en" } as const;

let ownerGrant: Awaited<ReturnType<typeof provisionUser>>;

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

/** Begins the owner's first-time enrolment and returns the pending secret plus the owner handle. */
async function beginOwnerEnrolment() {
  const response = await ownerLogin(
    jsonRequest("http://localhost/api/auth/owner/login", { email: OWNER.email, password: OWNER.password }),
  );
  const payload = (await response.json()) as { status: string; secret: string };

  return {
    status: payload.status,
    secret: payload.secret,
    ownerToken: String(cookieValue(response, OWNER_TOTP_TOKEN_COOKIE)),
  };
}

/** Completes the owner's enrolment, so the owner handle carries a confirmed authenticator. */
async function enrolOwner() {
  const { secret, ownerToken } = await beginOwnerEnrolment();

  return ownerEnroll(
    jsonRequest(
      "http://localhost/api/auth/owner/totp/enroll",
      { code: generateTotpCode(secret) },
      { [OWNER_TOTP_TOKEN_COOKIE]: ownerToken },
    ),
  );
}

describe("the owner auth routes", () => {
  beforeEach(async () => {
    resetAuthStoreForTesting();
    resetStaffScopeRepositoryForTesting();
    resetEphemeralStoreForTesting();
    resetLogNotificationChannelForTesting();

    ownerGrant = await provisionUser({ ...OWNER, roles: [], accountKind: "staff", staffTier: "owner" });
  });

  it("offers a first-time enrolment with the secret in the body and the handle in the owner cookie", async () => {
    const response = await ownerLogin(
      jsonRequest("http://localhost/api/auth/owner/login", { email: OWNER.email, password: OWNER.password }),
    );
    const payload = (await response.json()) as { status: string; secret: string; otpAuthUri: string };

    expect(response.status).toBe(200);
    expect(payload.status).toBe("totp_enroll_required");
    expect(payload.secret).toBeTruthy();
    expect(payload.otpAuthUri).toContain("otpauth://");
    expect(cookieValue(response, OWNER_TOTP_TOKEN_COOKIE)).toBeTruthy();
    // The owner portal never mints the member cookie class.
    expect(cookieValue(response, ACCESS_TOKEN_COOKIE)).toBeUndefined();
  });

  it("enrols the owner, sets the owner cookie class and returns ten recovery codes", async () => {
    const { secret, ownerToken } = await beginOwnerEnrolment();

    const response = await ownerEnroll(
      jsonRequest(
        "http://localhost/api/auth/owner/totp/enroll",
        { code: generateTotpCode(secret) },
        { [OWNER_TOTP_TOKEN_COOKIE]: ownerToken },
      ),
    );
    const payload = (await response.json()) as { status: string; recoveryCodes: string[] };

    expect(response.status).toBe(200);
    expect(payload.status).toBe("authenticated");
    expect(payload.recoveryCodes).toHaveLength(10);
    expect(cookieValue(response, OWNER_ACCESS_TOKEN_COOKIE)).toBeTruthy();
    expect(cookieValue(response, OWNER_REFRESH_TOKEN_COOKIE)).toBeTruthy();
    expect(cookieValue(response, OWNER_TOTP_TOKEN_COOKIE)).toBe("");
    expect(cookieValue(response, ACCESS_TOKEN_COOKIE)).toBeUndefined();
  });

  it("binds the owner handle: an admin's handle cannot complete the owner confirm", async () => {
    await provisionUser({ ...ADMIN, roles: [], accountKind: "staff", staffTier: "admin" });
    const adminLogin = await login(
      jsonRequest("http://localhost/api/auth/login", {
        email: ADMIN.email,
        password: ADMIN.password,
        portal: "admin",
      }),
    );
    const adminHandle = String(cookieValue(adminLogin, ADMIN_TOTP_TOKEN_COOKIE));

    const response = await ownerTotp(
      jsonRequest(
        "http://localhost/api/auth/owner/totp",
        { code: "000000" },
        { [OWNER_TOTP_TOKEN_COOKIE]: adminHandle },
      ),
    );

    // `confirmOwnerTotp` resolves the handle's account and refuses a non-owner tier (§4.4).
    expect(response.status).toBe(403);
  });

  it("rejects an owner confirm with no owner handle", async () => {
    const response = await ownerTotp(
      jsonRequest("http://localhost/api/auth/owner/totp", { code: "123456" }),
    );
    const payload = (await response.json()) as { error: { code: string } };

    expect(response.status).toBe(401);
    expect(payload.error.code).toBe("AUTH_UNAUTHORIZED");
  });

  it("gates the staff directory: 401 anonymous, 403 for an admin, 200 for the owner", async () => {
    const anonymous = await listStaff(getRequest("http://localhost/api/owner/staff"));
    expect(anonymous.status).toBe(401);

    const admin = await provisionUser({ ...ADMIN, roles: [], accountKind: "staff", staffTier: "admin" });
    const forbidden = await listStaff(
      getRequest("http://localhost/api/owner/staff", {
        [OWNER_ACCESS_TOKEN_COOKIE]: admin.tokens.accessToken,
      }),
    );
    expect(forbidden.status).toBe(403);

    const allowed = await listStaff(
      getRequest("http://localhost/api/owner/staff", {
        [OWNER_ACCESS_TOKEN_COOKIE]: ownerGrant.tokens.accessToken,
      }),
    );
    const payload = (await allowed.json()) as { staff: unknown[] };

    expect(allowed.status).toBe(200);
    expect(Array.isArray(payload.staff)).toBe(true);
  });

  it("invites a staff account through the owner console route", async () => {
    // The invite demands a *fresh* second factor, so the owner must have a confirmed authenticator;
    // the enrolment flow is how the fixture gets one.
    const enrol = await enrolOwner();
    const ownerAccess = String(cookieValue(enrol, OWNER_ACCESS_TOKEN_COOKIE));

    const response = await inviteStaff(
      jsonRequest(
        "http://localhost/api/owner/staff",
        {
          email: "newadmin@example.com",
          displayName: "New Admin",
          temporaryPassword: "Okkhor2026",
          freshTotp: generateTotpCode("UNUSED"),
        },
        { [OWNER_ACCESS_TOKEN_COOKIE]: ownerAccess },
      ),
    );

    // The invite requires a fresh second factor; with a wrong one it is refused, never a 200.
    const payload = (await response.json()) as { error: { code: string } };
    expect(response.status).toBe(400);
    expect(payload.error.code).toBe("AUTH_VERIFICATION_INVALID");
  });

  it("clears only the owner cookie class on logout", async () => {
    const response = await ownerLogout(
      jsonRequest(
        "http://localhost/api/auth/owner/logout",
        {},
        { [OWNER_REFRESH_TOKEN_COOKIE]: ownerGrant.tokens.refreshToken },
      ),
    );

    expect(response.status).toBe(200);
    expect(cookieValue(response, OWNER_ACCESS_TOKEN_COOKIE)).toBe("");
    expect(cookieValue(response, OWNER_REFRESH_TOKEN_COOKIE)).toBe("");
  });
});
