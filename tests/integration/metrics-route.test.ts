// @vitest-environment node
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { GET } from "@/app/api/metrics/route";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import {
  incrementCounter,
  resetMetricsForTesting,
} from "@/src/modules/platform/infrastructure/metrics";

vi.mock("@/src/modules/identity/application/auth-service", () => ({
  getSessionFromAccessToken: vi.fn(async (token: string) => {
    if (token === "admin-token") {
      return {
        user: { id: "u-admin", roles: [] },
        sessionId: "s-admin",
        claims: {
          sub: "u-admin",
          sessionId: "s-admin",
          emailVerified: true,
          aud: "staff",
          staffTier: "admin",
          scopes: ["analytics-viewer"],
          type: "access",
        },
      };
    }

    if (token === "member-token") {
      return {
        user: { id: "u-member", roles: ["learner"] },
        sessionId: "s-member",
        claims: {
          sub: "u-member",
          sessionId: "s-member",
          emailVerified: true,
          aud: "member",
          roles: ["learner"],
          type: "access",
        },
      };
    }

    throw new Error("invalid token");
  }),
}));

function request(token?: string): NextRequest {
  const req = new NextRequest("http://localhost/api/metrics", { method: "GET" });

  if (token) {
    req.cookies.set(ACCESS_TOKEN_COOKIE, token);
  }

  return req;
}

describe("GET /api/metrics", () => {
  afterEach(() => resetMetricsForTesting());

  it("rejects an unauthenticated caller", async () => {
    expect((await GET(request())).status).toBe(401);
  });

  it("rejects an invalid token", async () => {
    expect((await GET(request("bogus"))).status).toBe(401);
  });

  it("rejects a non-admin member", async () => {
    expect((await GET(request("member-token"))).status).toBe(403);
  });

  it("returns the counters and gauges for an admin, uncached", async () => {
    incrementCounter("outbox.events", { outcome: "published" }, 3);

    const response = await GET(request("admin-token"));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(body.counters).toContainEqual({
      name: "outbox.events",
      labels: { outcome: "published" },
      value: 3,
    });
    expect(body.gauges).toEqual([]);
  });
});
