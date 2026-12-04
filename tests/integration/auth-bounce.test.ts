import { vi } from "vitest";
import { NextRequest } from "next/server";

import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";

vi.mock("@/src/modules/identity/domain/auth-jwt", async () => {
  const actual = await vi.importActual<typeof import("@/src/modules/identity/domain/auth-jwt")>(
    "@/src/modules/identity/domain/auth-jwt",
  );

  return {
    ...actual,
    verifyAccessTokenEdge: vi.fn(async () => ({
      sub: "u-1",
      sessionId: "sess-1",
      emailVerified: true,
      roles: ["learner"],
      type: "access" as const,
    })),
  };
});

import { middleware, config } from "@/middleware";

const BOUNCE_PATH = "/auth/bounce";

describe("auth bounce", () => {
  it("keeps the bounce route out of the matcher so it is reachable pre-session", () => {
    expect(config.matcher).not.toContain(BOUNCE_PATH);
    expect(config.matcher).not.toContain(`${BOUNCE_PATH}/:path*`);
  });

  it("redirects a cross-site top-level deep link to the same-site bounce hop", async () => {
    const request = new NextRequest("http://localhost/library", {
      headers: { "sec-fetch-site": "cross-site" },
    });
    const response = await middleware(request);

    expect(response.status).toBe(307);

    const location = new URL(String(response.headers.get("location")));
    expect(location.pathname).toBe(BOUNCE_PATH);
    expect(location.searchParams.get("next")).toBe("/library");
  });

  it("falls through to /auth on the same-site hop instead of looping back to the bounce", async () => {
    const request = new NextRequest("http://localhost/library", {
      headers: { "sec-fetch-site": "same-site" },
    });
    const response = await middleware(request);
    const location = String(response.headers.get("location"));

    expect(response.status).toBe(307);
    expect(location).toContain("/auth?");
    expect(location).not.toContain(BOUNCE_PATH);
  });

  it("reaches the target on the same-site hop once authenticated", async () => {
    const request = new NextRequest("http://localhost/library", {
      headers: { "sec-fetch-site": "same-site" },
    });
    request.cookies.set(ACCESS_TOKEN_COOKIE, "mock-access-token");

    expect((await middleware(request)).status).toBe(200);
  });
});
