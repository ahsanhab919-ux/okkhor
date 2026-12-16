import { NextRequest } from "next/server";
import { vi } from "vitest";

import {
  ACCESS_TOKEN_COOKIE,
  DEVICE_TOKEN_COOKIE,
  REFRESH_TOKEN_COOKIE,
} from "@/src/modules/identity/domain/auth-config";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import { provisionUser } from "@/src/modules/identity/application/auth-service";
import { resetEphemeralStoreForTesting } from "@/src/modules/platform/infrastructure/ephemeral-store";
import { resetLogNotificationChannelForTesting } from "@/src/modules/platform/infrastructure/log-notification-channel";

import { POST as refresh } from "@/app/api/auth/refresh/route";
import { POST as register } from "@/app/api/auth/register/route";

const MEMBER_EMAIL = "rotator@example.com";
const MEMBER_PASSWORD = "Okkhor2026";

function requestWithCookies(url: string, cookies: Record<string, string>, body?: unknown) {
  const request = new NextRequest(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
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
    displayName: "Session Rotator",
    password: MEMBER_PASSWORD,
    locale: "bn-BD",
  };
}

describe("refresh reuse detection", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetEphemeralStoreForTesting();
    resetLogNotificationChannelForTesting();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("rotates a bound refresh token, then revokes the family on a late replay", async () => {
    const registered = await register(
      requestWithCookies("http://localhost/api/auth/register", {}, registerBody()),
    );
    const originalRefresh = String(cookieValue(registered, REFRESH_TOKEN_COOKIE));
    const deviceToken = String(cookieValue(registered, DEVICE_TOKEN_COOKIE));

    expect(cookieValue(registered, ACCESS_TOKEN_COOKIE)).toBeTruthy();
    expect(originalRefresh).toBeTruthy();
    expect(deviceToken).toBeTruthy();

    const first = await refresh(
      requestWithCookies("http://localhost/api/auth/refresh", {
        [REFRESH_TOKEN_COOKIE]: originalRefresh,
        [DEVICE_TOKEN_COOKIE]: deviceToken,
      }),
    );
    const successor = String(cookieValue(first, REFRESH_TOKEN_COOKIE));

    expect(first.status).toBe(200);
    expect(successor).toBeTruthy();
    expect(successor).not.toBe(originalRefresh);

    const now = Date.now();
    vi.useFakeTimers();
    vi.setSystemTime(now + 60_000); // past the 15 s grace window

    const replay = await refresh(
      requestWithCookies("http://localhost/api/auth/refresh", {
        [REFRESH_TOKEN_COOKIE]: originalRefresh,
        [DEVICE_TOKEN_COOKIE]: deviceToken,
      }),
    );

    expect(replay.status).toBe(401);
    expect(((await replay.json()) as { error: { code: string } }).error.code).toBe("AUTH_TOKEN_INVALID");
    expect(cookieValue(replay, REFRESH_TOKEN_COOKIE)).toBe("");

    // The late replay revoked the whole family, so the successor just minted is dead too.
    const successorReplay = await refresh(
      requestWithCookies("http://localhost/api/auth/refresh", {
        [REFRESH_TOKEN_COOKIE]: successor,
        [DEVICE_TOKEN_COOKIE]: deviceToken,
      }),
    );

    expect(successorReplay.status).toBe(401);
    expect(cookieValue(successorReplay, ACCESS_TOKEN_COOKIE)).toBe("");
  });

  it("rejects a bound refresh token presented without its device cookie (D-12)", async () => {
    const registered = await register(
      requestWithCookies("http://localhost/api/auth/register", {}, registerBody()),
    );
    const refreshCookie = String(cookieValue(registered, REFRESH_TOKEN_COOKIE));

    const response = await refresh(
      requestWithCookies("http://localhost/api/auth/refresh", {
        [REFRESH_TOKEN_COOKIE]: refreshCookie,
      }),
    );

    expect(response.status).toBe(401);
    expect(((await response.json()) as { error: { code: string } }).error.code).toBe("AUTH_TOKEN_INVALID");
  });

  it("accepts an administrator's refresh token but refuses the owner's on the member route", async () => {
    const admin = await provisionUser({
      email: "refresh-admin@example.com",
      displayName: "Refresh Admin",
      password: MEMBER_PASSWORD,
      locale: "en",
      roles: [],
      accountKind: "staff",
      staffTier: "admin",
    });
    const owner = await provisionUser({
      email: "refresh-owner@example.com",
      displayName: "Refresh Owner",
      password: MEMBER_PASSWORD,
      locale: "en",
      roles: [],
      accountKind: "staff",
      staffTier: "owner",
    });

    // An administrator signs in on the member cookie class, so its refresh token rotates here. The
    // session is device-bound (D-12), so its `okkhor_device` cookie must ride along — omitting it
    // would 401 for the wrong reason and hide whether a staff session is actually accepted.
    const adminRefresh = await refresh(
      requestWithCookies("http://localhost/api/auth/refresh", {
        [REFRESH_TOKEN_COOKIE]: admin.tokens.refreshToken,
        [DEVICE_TOKEN_COOKIE]: String(admin.deviceToken),
      }),
    );

    expect(adminRefresh.status).toBe(200);
    expect(cookieValue(adminRefresh, ACCESS_TOKEN_COOKIE)).toBeTruthy();

    // The owner holds its own cookie class and refresh route; a leaked owner refresh token must not
    // redeem into a member session here, even when its device cookie is presented with it.
    const ownerRefresh = await refresh(
      requestWithCookies("http://localhost/api/auth/refresh", {
        [REFRESH_TOKEN_COOKIE]: owner.tokens.refreshToken,
        [DEVICE_TOKEN_COOKIE]: String(owner.deviceToken),
      }),
    );

    expect(ownerRefresh.status).toBe(401);
    expect(((await ownerRefresh.json()) as { error: { code: string } }).error.code).toBe("AUTH_TOKEN_INVALID");
    expect(cookieValue(ownerRefresh, ACCESS_TOKEN_COOKIE)).toBe("");
  });
});
