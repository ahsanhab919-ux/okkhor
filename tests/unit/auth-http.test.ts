import { NextRequest, NextResponse } from "next/server";
import { vi } from "vitest";

import {
  ACCESS_TOKEN_COOKIE,
  DEVICE_TOKEN_COOKIE,
  REFRESH_TOKEN_COOKIE,
  STEPUP_TOKEN_COOKIE,
} from "@/src/modules/identity/domain/auth-config";
import {
  clearAuthCookies,
  clearDeviceCookie,
  clearStepUpCookie,
  getClientIdentifier,
  setAuthCookies,
  setDeviceCookie,
  setStepUpCookie,
} from "@/src/modules/identity/api/auth-http";

/** Reads the real `Set-Cookie` strings Next.js would send (verified to work under the jsdom env). */
function allCookies(response: NextResponse) {
  return (response.headers as unknown as { getSetCookie: () => string[] }).getSetCookie();
}

function cookieFor(response: NextResponse, name: string) {
  return allCookies(response).find((header) => header.startsWith(`${name}=`)) ?? "";
}

function pathOf(header: string) {
  return /path=([^;]*)/i.exec(header)?.[1] ?? "";
}

const TOKENS = {
  accessToken: "access-1",
  refreshToken: "refresh-1",
  accessExpiresAt: "2026-12-04T00:15:00.000Z",
  refreshExpiresAt: "2026-12-11T00:00:00.000Z",
};

describe("auth http cookies", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("pins the access cookie to strict, httpOnly at the root path", () => {
    const response = NextResponse.json({ ok: true });
    setAuthCookies(response, TOKENS);

    const access = cookieFor(response, ACCESS_TOKEN_COOKIE);

    expect(/;\s*httponly/i.test(access)).toBe(true);
    expect(/samesite=strict/i.test(access)).toBe(true);
    expect(pathOf(access)).toBe("/");
  });

  it("narrows the refresh cookie to /api/auth so it never rides ordinary app requests", () => {
    const response = NextResponse.json({ ok: true });
    setAuthCookies(response, TOKENS);

    const refresh = cookieFor(response, REFRESH_TOKEN_COOKIE);

    expect(/;\s*httponly/i.test(refresh)).toBe(true);
    expect(/samesite=strict/i.test(refresh)).toBe(true);
    expect(pathOf(refresh)).toBe("/api/auth");
  });

  it("clears both auth cookies with the same paths they were set with", () => {
    const response = NextResponse.json({ ok: true });
    clearAuthCookies(response);

    expect(pathOf(cookieFor(response, ACCESS_TOKEN_COOKIE))).toBe("/");
    expect(pathOf(cookieFor(response, REFRESH_TOKEN_COOKIE))).toBe("/api/auth");
  });

  it("scopes the device cookie to the root and the step-up cookie to /api/auth", () => {
    const response = NextResponse.json({ ok: true });
    setDeviceCookie(response, "raw-device");
    setStepUpCookie(response, "stepup-jwt");

    expect(pathOf(cookieFor(response, DEVICE_TOKEN_COOKIE))).toBe("/");
    expect(pathOf(cookieFor(response, STEPUP_TOKEN_COOKIE))).toBe("/api/auth");
    expect(/samesite=strict/i.test(cookieFor(response, DEVICE_TOKEN_COOKIE))).toBe(true);
    expect(/samesite=strict/i.test(cookieFor(response, STEPUP_TOKEN_COOKIE))).toBe(true);
  });

  it("adds the Secure attribute only in production", () => {
    const dev = NextResponse.json({ ok: true });
    setAuthCookies(dev, TOKENS);
    expect(allCookies(dev).join("\n")).not.toMatch(/;\s*secure/i);

    vi.stubEnv("NODE_ENV", "production");
    const hardened = NextResponse.json({ ok: true });
    setAuthCookies(hardened, TOKENS);

    expect(/;\s*secure/i.test(cookieFor(hardened, ACCESS_TOKEN_COOKIE))).toBe(true);
    expect(/;\s*secure/i.test(cookieFor(hardened, REFRESH_TOKEN_COOKIE))).toBe(true);
  });

  it("clears the device and step-up cookies on their own paths", () => {
    const response = NextResponse.json({ ok: true });
    clearDeviceCookie(response);
    clearStepUpCookie(response);

    expect(pathOf(cookieFor(response, DEVICE_TOKEN_COOKIE))).toBe("/");
    expect(pathOf(cookieFor(response, STEPUP_TOKEN_COOKIE))).toBe("/api/auth");
  });
});

describe("getClientIdentifier", () => {
  it("prefers cf-connecting-ip, then x-real-ip, then the unknown sentinel", () => {
    expect(
      getClientIdentifier(
        new NextRequest("http://localhost/", {
          headers: { "cf-connecting-ip": "203.0.113.7", "x-real-ip": "198.51.100.9" },
        }),
      ),
    ).toBe("203.0.113.7");

    expect(
      getClientIdentifier(
        new NextRequest("http://localhost/", { headers: { "x-real-ip": "198.51.100.9" } }),
      ),
    ).toBe("198.51.100.9");

    expect(getClientIdentifier(new NextRequest("http://localhost/"))).toBe("unknown");
  });

  it("never trusts the client-controllable x-forwarded-for header", () => {
    const request = new NextRequest("http://localhost/", {
      headers: { "x-forwarded-for": "203.0.113.7, 10.0.0.1" },
    });

    expect(getClientIdentifier(request)).toBe("unknown");
  });
});
