import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { POST as confirmLoginCode } from "@/app/api/auth/login-code/confirm/route";
import { POST as requestLoginCode } from "@/app/api/auth/login-code/request/route";
import { POST as login } from "@/app/api/auth/login/route";
import {
  ACCESS_TOKEN_COOKIE,
  DEVICE_TOKEN_COOKIE,
  REFRESH_TOKEN_COOKIE,
} from "@/src/modules/identity/domain/auth-config";
import { provisionUser } from "@/src/modules/identity/application/auth-service";
import { createMemberProfile } from "@/src/modules/identity/application/member-profiles-service";
import {
  getMemoryAuthRepository,
  resetAuthStoreForTesting,
} from "@/src/modules/identity/infrastructure/auth-store";
import { resetMemberProfilesForTesting } from "@/src/modules/identity/infrastructure/member-profiles-repository";
import { resetEphemeralStoreForTesting } from "@/src/modules/platform/infrastructure/ephemeral-store";
import { resetLogNotificationChannelForTesting } from "@/src/modules/platform/infrastructure/log-notification-channel";

function jsonRequest(url: string, body: unknown, cookies?: Record<string, string>) {
  const req = new NextRequest(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (cookies) {
    for (const [k, v] of Object.entries(cookies)) {
      req.cookies.set(k, v);
    }
  }
  return req;
}

function getSetCookies(response: Response): string[] {
  return (response.headers as unknown as { getSetCookie: () => string[] }).getSetCookie();
}

describe("Netflix Sign-In Parity APIs (phone login, rememberMe, login-code, profileCount)", () => {
  beforeEach(() => {
    vi.unstubAllEnvs();
    resetAuthStoreForTesting();
    resetEphemeralStoreForTesting();
    resetLogNotificationChannelForTesting();
    resetMemberProfilesForTesting();
  });

  it("allows login via verified Bangladesh phone identifier, rejects unverified phone, and respects rememberMe=false", async () => {
    const grant = await provisionUser({
      email: "phone-member@example.com",
      phoneNumber: "01711223344",
      displayName: "Phone Member",
      password: "Password123",
    });

    // Add a second profile so profileCount should be 2
    await createMemberProfile(grant.user.id, grant.user.displayName, "standard", {
      name: "Kids",
      isKids: true,
    });

    // Unverified phone must be rejected with 401
    const unverifiedRes = await login(
      jsonRequest(
        "http://localhost/api/auth/login",
        { identifier: "01711223344", password: "Password123" },
        grant.deviceToken ? { [DEVICE_TOKEN_COOKIE]: grant.deviceToken } : undefined,
      ),
    );
    expect(unverifiedRes.status).toBe(401);

    // Mark phone as verified
    const repo = getMemoryAuthRepository();
    const stored = await repo.getUserById(grant.user.id);
    expect(stored).toBeDefined();
    stored!.phoneVerifiedAt = new Date().toISOString();
    await repo.updateUser(stored!);

    // Now login with local phone format + rememberMe: false succeeds
    const okRes = await login(
      jsonRequest(
        "http://localhost/api/auth/login",
        { identifier: "01711223344", password: "Password123", rememberMe: false },
        grant.deviceToken ? { [DEVICE_TOKEN_COOKIE]: grant.deviceToken } : undefined,
      ),
    );
    expect(okRes.status).toBe(200);
    const body = (await okRes.json()) as {
      status: string;
      user: { id: string; email: string };
      profileCount: number;
    };
    expect(body.status).toBe("authenticated");
    expect(body.user.id).toBe(grant.user.id);
    expect(body.profileCount).toBe(2);

    const setCookies = getSetCookies(okRes);
    const accessCookie = setCookies.find((c) => c.startsWith(`${ACCESS_TOKEN_COOKIE}=`)) ?? "";
    const refreshCookie = setCookies.find((c) => c.startsWith(`${REFRESH_TOKEN_COOKIE}=`)) ?? "";
    expect(accessCookie).toContain(`${ACCESS_TOKEN_COOKIE}=`);
    expect(refreshCookie).toContain(`${REFRESH_TOKEN_COOKIE}=`);
    expect(/max-age=/i.test(accessCookie)).toBe(false);
    expect(/max-age=/i.test(refreshCookie)).toBe(false);
  });

  it("issues and confirms a passwordless 6-digit login code and returns neutral 200 for unknown accounts", async () => {
    const grant = await provisionUser({
      email: "otp-member@example.com",
      displayName: "OTP Member",
      password: "Password123",
    });

    // Unknown account returns neutral 200 without codePreview
    const unknownRes = await requestLoginCode(
      jsonRequest("http://localhost/api/auth/login-code/request", {
        identifier: "nobody@example.com",
      }),
    );
    expect(unknownRes.status).toBe(200);
    const unknownBody = (await unknownRes.json()) as {
      accepted: boolean;
      codePreview?: string;
    };
    expect(unknownBody.accepted).toBe(true);
    expect(unknownBody.codePreview).toBeUndefined();

    // Known member receives codePreview in test/log mode
    const reqRes = await requestLoginCode(
      jsonRequest("http://localhost/api/auth/login-code/request", {
        identifier: "otp-member@example.com",
      }),
    );
    expect(reqRes.status).toBe(200);
    const reqBody = (await reqRes.json()) as {
      accepted: boolean;
      message: string;
      codePreview?: string;
    };
    expect(reqBody.accepted).toBe(true);
    expect(reqBody.codePreview).toMatch(/^\d{6}$/);

    // Wrong code returns 401
    const badRes = await confirmLoginCode(
      jsonRequest("http://localhost/api/auth/login-code/confirm", {
        identifier: "otp-member@example.com",
        code: reqBody.codePreview === "000000" ? "111111" : "000000",
      }),
    );
    expect(badRes.status).toBe(401);

    // Valid code returns 200 authenticated, sets cookies respecting rememberMe: false, and includes profileCount
    const confirmRes = await confirmLoginCode(
      jsonRequest("http://localhost/api/auth/login-code/confirm", {
        identifier: "otp-member@example.com",
        code: reqBody.codePreview,
        rememberMe: false,
      }),
    );
    expect(confirmRes.status).toBe(200);
    const confirmBody = (await confirmRes.json()) as {
      status: string;
      user: { id: string };
      profileCount: number;
    };
    expect(confirmBody.status).toBe("authenticated");
    expect(confirmBody.user.id).toBe(grant.user.id);
    expect(confirmBody.profileCount).toBe(1);

    const setCookies = getSetCookies(confirmRes);
    const accessCookie = setCookies.find((c) => c.startsWith(`${ACCESS_TOKEN_COOKIE}=`)) ?? "";
    expect(accessCookie).toContain(`${ACCESS_TOKEN_COOKIE}=`);
    expect(/max-age=/i.test(accessCookie)).toBe(false);

    // Replaying the same single-use code returns 401
    const replayRes = await confirmLoginCode(
      jsonRequest("http://localhost/api/auth/login-code/confirm", {
        identifier: "otp-member@example.com",
        code: reqBody.codePreview,
      }),
    );
    expect(replayRes.status).toBe(401);
  });
});
