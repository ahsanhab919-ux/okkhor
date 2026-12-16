import { NextResponse } from "next/server";
import { describe, expect, it } from "vitest";

import {
  clearOwnerAuthCookies,
  clearOwnerTotpCookie,
  setOwnerAuthCookies,
  setOwnerTotpCookie,
} from "@/src/modules/identity/api/auth-http";
import {
  OWNER_ACCESS_TOKEN_COOKIE,
  OWNER_REFRESH_TOKEN_COOKIE,
  OWNER_TOTP_TOKEN_COOKIE,
} from "@/src/modules/identity/domain/auth-config";

describe("the owner cookie class", () => {
  const TOKENS = {
    accessToken: "a",
    refreshToken: "r",
    accessExpiresAt: "2026-12-12T00:10:00.000Z",
    refreshExpiresAt: "2026-12-12T12:00:00.000Z",
  };

  it("writes two cookies under the owner names, never the member names", () => {
    const response = NextResponse.json({});
    setOwnerAuthCookies(response, TOKENS);

    const names = response.cookies.getAll().map((cookie) => cookie.name);

    expect(names).toEqual([OWNER_ACCESS_TOKEN_COOKIE, OWNER_REFRESH_TOKEN_COOKIE]);
  });

  it("narrows the owner refresh and TOTP handles to /api/auth and the owner access to /", () => {
    const response = NextResponse.json({});
    setOwnerAuthCookies(response, TOKENS);
    setOwnerTotpCookie(response, "t");

    const byName = new Map(response.cookies.getAll().map((cookie) => [cookie.name, cookie]));

    expect(byName.get(OWNER_ACCESS_TOKEN_COOKIE)?.path).toBe("/");
    expect(byName.get(OWNER_REFRESH_TOKEN_COOKIE)?.path).toBe("/api/auth");
    expect(byName.get(OWNER_TOTP_TOKEN_COOKIE)?.path).toBe("/api/auth");
  });

  it("expires every owner cookie it set, at the same path it set it", () => {
    const response = NextResponse.json({});
    setOwnerAuthCookies(response, TOKENS);
    setOwnerTotpCookie(response, "t");

    const cleared = NextResponse.json({});
    clearOwnerAuthCookies(cleared);
    clearOwnerTotpCookie(cleared);

    const byName = new Map(cleared.cookies.getAll().map((cookie) => [cookie.name, cookie]));

    expect(byName.get(OWNER_ACCESS_TOKEN_COOKIE)).toMatchObject({ value: "", path: "/" });
    expect(byName.get(OWNER_REFRESH_TOKEN_COOKIE)).toMatchObject({ value: "", path: "/api/auth" });
    expect(byName.get(OWNER_TOTP_TOKEN_COOKIE)).toMatchObject({ value: "", path: "/api/auth" });
  });
});
