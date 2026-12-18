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
      aud: "member" as const,
      roles: ["learner"],
      type: "access" as const,
    })),
  };
});

import { middleware } from "@/middleware";

describe("auth middleware", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
  });

  it("redirects unauthenticated requests to /auth", async () => {
    const response = await middleware(new NextRequest("http://localhost/library"));

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toContain("/auth");
  });

  it("sends a cross-site deep link to the same-site bounce hop, not straight to /auth", async () => {
    const request = new NextRequest("http://localhost/library", {
      headers: { "sec-fetch-site": "cross-site" },
    });
    const response = await middleware(request);

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toContain("/auth/bounce");
    expect(response.headers.get("location")).toContain(`next=${encodeURIComponent("/library")}`);
  });

  it("allows authenticated requests through", async () => {
    const request = new NextRequest("http://localhost/library");
    request.cookies.set(ACCESS_TOKEN_COOKIE, "mock-access-token");
    const response = await middleware(request);

    expect(response.status).toBe(200);
    expect(response.headers.get("location")).toBeNull();
  });

  it("leaves the community category browse route open to an anonymous reader", async () => {
    // Reading is view-open (the write actions stay gated at the API edge), so the edge rewrites the
    // path to its default locale and lets it through rather than redirecting to /auth.
    const response = await middleware(new NextRequest("http://localhost/categories/General"));

    expect(response.status).toBe(200);
    expect(response.headers.get("location")).toBeNull();
  });

  it("redirects an unverified member to /auth/verify with the original destination", async () => {
    vi.mocked(verifyAccessTokenEdge).mockResolvedValueOnce({
      sub: "u-1",
      sessionId: "sess-1",
      emailVerified: false,
      aud: "member" as const,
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
    vi.mocked(verifyAccessTokenEdge).mockResolvedValueOnce({
      sub: "u-1",
      sessionId: "sess-1",
      emailVerified: false,
      aud: "member" as const,
      roles: ["learner"],
      type: "access" as const,
    });
    const request = new NextRequest("http://localhost/auth/verify");
    request.cookies.set(ACCESS_TOKEN_COOKIE, "mock-access-token");

    expect((await middleware(request)).status).toBe(200);
  });

  it("sends a member session off /admin to /home, never to /auth (spec §4.2)", async () => {
    const request = new NextRequest("http://localhost/admin");
    request.cookies.set(ACCESS_TOKEN_COOKIE, "mock-access-token");
    const response = await middleware(request);

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toContain("/home");
  });

  it("sends a member session off /admin-console to /home, never to /auth (spec §4.2)", async () => {
    const request = new NextRequest("http://localhost/admin-console");
    request.cookies.set(ACCESS_TOKEN_COOKIE, "mock-access-token");
    const response = await middleware(request);

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toContain("/home");
  });

  it("admits a staff session to /admin", async () => {
    vi.mocked(verifyAccessTokenEdge).mockResolvedValueOnce({
      sub: "u-admin",
      sessionId: "sess-admin",
      emailVerified: true,
      aud: "staff" as const,
      staffTier: "admin" as const,
      scopes: [],
      type: "access" as const,
    });
    const request = new NextRequest("http://localhost/admin");
    request.cookies.set(ACCESS_TOKEN_COOKIE, "mock-access-token");

    expect((await middleware(request)).status).toBe(200);
  });
});

describe("edge-IP gate (L3)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("rejects an edge-less request in production", async () => {
    vi.stubEnv("NODE_ENV", "production");

    const response = await middleware(new NextRequest("http://localhost/community"));

    expect(response.status).toBe(403);
    expect(((await response.json()) as { error: { code: string } }).error.code).toBe("EDGE_UNTRUSTED");
  });

  it("exempts the health probes", async () => {
    vi.stubEnv("NODE_ENV", "production");

    expect((await middleware(new NextRequest("http://localhost/api/health"))).status).toBe(200);
    expect((await middleware(new NextRequest("http://localhost/api/health/ready"))).status).toBe(200);
  });

  it("admits a request carrying the edge IP", async () => {
    vi.stubEnv("NODE_ENV", "production");

    const request = new NextRequest("http://localhost/library", {
      headers: { "cf-connecting-ip": "203.0.113.7", "x-real-ip": "173.245.48.1" },
    });

    expect((await middleware(request)).status).toBe(307);
  });

  it("mints a correlation id, discarding any client-supplied value, and echoes it", async () => {
    vi.stubEnv("NODE_ENV", "production");

    const response = await middleware(
      new NextRequest("http://localhost/api/health", {
        headers: { "x-request-id": "client-supplied" },
      }),
    );

    const requestId = response.headers.get("x-request-id");

    expect(requestId).toBeTruthy();
    expect(requestId).not.toBe("client-supplied");
  });
});

describe("CSRF deny-by-default (L2)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("rejects a provenance-less POST in production", async () => {
    vi.stubEnv("NODE_ENV", "production");

    const request = new NextRequest("http://localhost/api/auth/login", {
      method: "POST",
      headers: { "cf-connecting-ip": "203.0.113.7", "x-real-ip": "173.245.48.1" },
    });
    const response = await middleware(request);

    expect(response.status).toBe(403);
    expect(((await response.json()) as { error: { code: string } }).error.code).toBe("CSRF_FORBIDDEN");
  });

  it("allow-lists the payment webhook and the CSP report collector", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const edge = { "cf-connecting-ip": "203.0.113.7", "x-real-ip": "173.245.48.1" };

    const webhook = await middleware(
      new NextRequest("http://localhost/api/payments/webhooks/stripe", { method: "POST", headers: edge }),
    );
    expect(webhook.status).toBe(200);

    const report = await middleware(
      new NextRequest("http://localhost/api/csp-report", { method: "POST", headers: edge }),
    );
    expect(report.status).toBe(200);
  });

  it("stays permissive outside production", async () => {
    const request = new NextRequest("http://localhost/api/auth/login", { method: "POST" });

    expect((await middleware(request)).status).toBe(200);
  });
});

describe("CSP header (L1)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("attaches a report-only CSP with a nonce to a document response and forwards it to App Router", async () => {
    const response = await middleware(new NextRequest("http://localhost/"));
    const csp = response.headers.get("content-security-policy-report-only");
    const forwardedNonce = response.headers.get("x-middleware-request-x-nonce");
    const forwardedCsp = response.headers.get("x-middleware-request-content-security-policy-report-only");

    expect(csp).toContain("script-src 'self' 'nonce-");
    expect(csp).toContain("'strict-dynamic'");
    expect(csp).toContain("report-uri /api/csp-report");
    expect(csp).not.toBeNull();
    expect(forwardedNonce).toMatch(/^[0-9a-f]{32}$/);
    expect(forwardedCsp).toBe(csp);
    expect(forwardedCsp).toContain(`'nonce-${forwardedNonce}'`);
  });

  it("uses the enforcing header name when CSP_MODE=enforce and forwards it on the request", async () => {
    vi.stubEnv("CSP_MODE", "enforce");

    const response = await middleware(new NextRequest("http://localhost/"));
    const csp = response.headers.get("content-security-policy");

    expect(csp).toContain("default-src 'self'");
    expect(response.headers.get("content-security-policy-report-only")).toBeNull();
    expect(response.headers.get("x-middleware-request-content-security-policy")).toBe(csp);
    expect(response.headers.get("x-middleware-request-content-security-policy-report-only")).toBeNull();
  });

  it("emits nothing when CSP_MODE=off", async () => {
    vi.stubEnv("CSP_MODE", "off");

    const response = await middleware(new NextRequest("http://localhost/"));

    expect(response.headers.get("content-security-policy")).toBeNull();
    expect(response.headers.get("content-security-policy-report-only")).toBeNull();
  });
});
