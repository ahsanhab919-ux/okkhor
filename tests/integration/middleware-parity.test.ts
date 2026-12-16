// @vitest-environment node
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { verifyAccessTokenEdge } from "@/src/modules/identity/domain/auth-jwt";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import { REQUEST_ID_HEADER } from "@/src/shared/http/request-id";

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

import { config, middleware } from "@/middleware";

function authed(url: string, headers: Record<string, string> = {}): NextRequest {
  const request = new NextRequest(url, { headers });
  request.cookies.set(ACCESS_TOKEN_COOKIE, "mock-access-token");
  return request;
}

beforeEach(() => {
  resetAuthStoreForTesting();
  vi.mocked(verifyAccessTokenEdge).mockClear();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

// Frozen legacy-ladder goldens. Each row is a request whose outcome the inline ladder fixed before G4.
describe("edge pipeline parity matrix", () => {
  it.each([
    { name: "root", url: "http://localhost/", status: 200, location: null },
    { name: "/auth", url: "http://localhost/auth", status: 200, location: null },
    { name: "/api/health", url: "http://localhost/api/health", status: 200, location: null },
  ])("keeps public path open: $name", async ({ url, status, location }) => {
    const response = await middleware(new NextRequest(url));

    expect(response.status).toBe(status);
    expect(response.headers.get("location")).toBe(location);
    expect(response.headers.get(REQUEST_ID_HEADER)).toBeTruthy();
  });

  it("redirects an unauthenticated protected path to /auth, echoing a correlation id", async () => {
    const response = await middleware(new NextRequest("http://localhost/home"));

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toContain("/auth");
    expect(response.headers.get(REQUEST_ID_HEADER)).toBeTruthy();
  });

  it("keeps the same-site bounce hop for a cross-site protected deep link", async () => {
    const response = await middleware(
      new NextRequest("http://localhost/library", { headers: { "sec-fetch-site": "cross-site" } }),
    );

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toContain("/auth/bounce");
    expect(response.headers.get("location")).toContain(`next=${encodeURIComponent("/library")}`);
  });

  it("hops a lapsed document navigation through the silent refresh route", async () => {
    vi.mocked(verifyAccessTokenEdge).mockRejectedValueOnce(new Error("expired"));

    const response = await middleware(
      authed("http://localhost/home", { "sec-fetch-dest": "document" }),
    );

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("http://localhost/api/auth/refresh?next=%2Fhome");
    expect(response.headers.get("set-cookie")).toContain("okkhor_auth_hop=1");
  });

  it("admits an authenticated member to a protected path with 200", async () => {
    const response = await middleware(authed("http://localhost/library"));

    expect(response.status).toBe(200);
    expect(response.headers.get("location")).toBeNull();
  });

  it("sends an unverified member to /auth/verify with the original destination", async () => {
    vi.mocked(verifyAccessTokenEdge).mockResolvedValueOnce({
      sub: "u-1",
      sessionId: "sess-1",
      emailVerified: false,
      aud: "member" as const,
      roles: ["learner"],
      type: "access" as const,
    });

    const response = await middleware(authed("http://localhost/settings"));

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toContain("/auth/verify");
    expect(response.headers.get("location")).toContain(`next=${encodeURIComponent("/settings")}`);
  });

  it("rejects an untrusted-edge production request with EDGE_UNTRUSTED", async () => {
    vi.stubEnv("NODE_ENV", "production");

    const response = await middleware(new NextRequest("http://localhost/api/community/threads"));

    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ error: { code: "EDGE_UNTRUSTED" } });
  });

  it("exempts the health probe from the trusted-edge gate in production", async () => {
    vi.stubEnv("NODE_ENV", "production");

    const response = await middleware(new NextRequest("http://localhost/api/health"));

    expect(response.status).toBe(200);
  });

  it("rejects a cross-site state-changing api call with CSRF_FORBIDDEN (trusted edge present)", async () => {
    vi.stubEnv("NODE_ENV", "production");

    const response = await middleware(
      new NextRequest("http://localhost/api/community/threads", {
        method: "POST",
        headers: {
          "sec-fetch-site": "cross-site",
          "cf-connecting-ip": "1.2.3.4",
          "x-real-ip": "173.245.48.1",
        },
      }),
    );

    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ error: { code: "CSRF_FORBIDDEN" } });
  });
});

// The bundled launch media (the seed episode's MP4 and its VTT captions, plus the sign-in sonic
// sting audio) ships under `public/`, so it must bypass the edge pipeline entirely — otherwise
// `localeRewriteFilter` rewrites `/media/x.mp4` to `/en/media/x.mp4` and the asset 404s.
describe("static asset passthrough", () => {
  const matcher = new RegExp(config.matcher[0]);

  it.each([".mp4", ".vtt", ".srt", ".wav", ".m4a"])(
    "excludes %s assets from the edge pipeline",
    (extension) => {
      expect(matcher.test(`/media/clip${extension}`)).toBe(false);
      expect(matcher.test(`/captions/track${extension}`)).toBe(false);
    },
  );

  it("still matches a localizable public page", () => {
    expect(matcher.test("/en/archive")).toBe(true);
    expect(matcher.test("/archive")).toBe(true);
  });
});
