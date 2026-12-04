import { vi } from "vitest";
import { NextRequest } from "next/server";

import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { verifyAccessTokenEdge } from "@/src/modules/identity/domain/auth-jwt";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";

vi.mock("@/src/modules/identity/domain/auth-jwt", async () => {
  const actual = await vi.importActual<typeof import("@/src/modules/identity/domain/auth-jwt")>(
    "@/src/modules/identity/domain/auth-jwt",
  );

  return {
    ...actual,
    verifyAccessTokenEdge: vi.fn(async () => ({
      sub: "u-1",
      sessionId: "sess-1",
      phoneNumber: "+8801712345678",
      emailVerified: true,
      roles: ["learner"],
      type: "access" as const,
    })),
  };
});

import { middleware, config } from "@/middleware";

describe("auth middleware", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
  });

  it("redirects unauthenticated requests to /auth", async () => {
    const response = await middleware(new NextRequest("http://localhost/community"));

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toContain("/auth");
  });

  it("sends a cross-site deep link to the same-site bounce hop, not straight to /auth", async () => {
    const request = new NextRequest("http://localhost/community", {
      headers: { "sec-fetch-site": "cross-site" },
    });
    const response = await middleware(request);

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toContain("/auth/bounce");
    expect(response.headers.get("location")).toContain(`next=${encodeURIComponent("/community")}`);
  });

  it("allows authenticated requests through", async () => {
    const request = new NextRequest("http://localhost/community");
    request.cookies.set(ACCESS_TOKEN_COOKIE, "mock-access-token");
    const response = await middleware(request);

    expect(response.status).toBe(200);
    expect(response.headers.get("location")).toBeNull();
  });

  it("guards the members-only category browse route at the edge", async () => {
    expect(config.matcher).toContain("/categories/:path*");

    const response = await middleware(new NextRequest("http://localhost/categories/General"));

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toContain(
      `next=${encodeURIComponent("/categories/General")}`,
    );
  });

  it("redirects an unverified member to /auth/verify with the original destination", async () => {
    vi.mocked(verifyAccessTokenEdge).mockResolvedValueOnce({
      sub: "u-1",
      sessionId: "sess-1",
      emailVerified: false,
      roles: ["learner"],
      type: "access" as const,
    });
    const request = new NextRequest("http://localhost/settings");
    request.cookies.set(ACCESS_TOKEN_COOKIE, "mock-access-token");

    const response = await middleware(request);

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toContain("/auth/verify");
    expect(response.headers.get("location")).toContain(`next=${encodeURIComponent("/settings")}`);
  });

  it("guards /auth/verify at the edge and lets an unverified member reach it without a loop", async () => {
    expect(config.matcher).toContain("/auth/verify");

    vi.mocked(verifyAccessTokenEdge).mockResolvedValueOnce({
      sub: "u-1",
      sessionId: "sess-1",
      emailVerified: false,
      roles: ["learner"],
      type: "access" as const,
    });
    const request = new NextRequest("http://localhost/auth/verify");
    request.cookies.set(ACCESS_TOKEN_COOKIE, "mock-access-token");

    expect((await middleware(request)).status).toBe(200);
  });

  it("redirects a non-admin token away from /admin", async () => {
    const request = new NextRequest("http://localhost/admin");
    request.cookies.set(ACCESS_TOKEN_COOKIE, "mock-access-token");
    const response = await middleware(request);

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toContain("/auth");
  });

  it("redirects a non-admin token away from /admin-console", async () => {
    const request = new NextRequest("http://localhost/admin-console");
    request.cookies.set(ACCESS_TOKEN_COOKIE, "mock-access-token");
    const response = await middleware(request);

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toContain("/auth");
  });

  it("admits an admin token to /admin", async () => {
    vi.mocked(verifyAccessTokenEdge).mockResolvedValueOnce({
      sub: "u-admin",
      sessionId: "sess-admin",
      phoneNumber: "+8801712345678",
      emailVerified: true,
      roles: ["admin"],
      type: "access" as const,
    });
    const request = new NextRequest("http://localhost/admin");
    request.cookies.set(ACCESS_TOKEN_COOKIE, "mock-access-token");

    expect((await middleware(request)).status).toBe(200);
  });
});
