// @vitest-environment node
import { describe, expect, it } from "vitest";

import { ACCESS_TOKEN_COOKIE, AUTH_HOP_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { signAccessToken } from "@/src/modules/identity/domain/auth-jwt";
import type { UserProfile } from "@/src/modules/identity/domain/auth-types";
import type { EdgeContext } from "@/src/modules/gateway/domain/edge-context";
import { sessionRefreshFilter } from "@/src/modules/gateway/filters/session-refresh-filter";

const stamp = "2026-12-06T00:00:00.000Z";

const member: UserProfile = {
  id: "u-1",
  email: "u-1@example.com",
  displayName: "User One",
  locale: "en",
  roles: ["learner"],
  accountKind: "member",
  emailVerifiedAt: stamp,
  createdAt: stamp,
  updatedAt: stamp,
  passwordUpdatedAt: stamp,
};

function makeContext(pathname: string, overrides: Partial<EdgeContext> = {}): EdgeContext {
  return {
    method: "GET",
    pathname,
    search: "",
    host: "okkhor.io",
    origin: "https://okkhor.io",
    headers: new Map(),
    clientIp: "1.2.3.4",
    forwardedRequestHeaders: {},
    responseHeaders: {},
    meta: {},
    requestId: "req-42",
    ...overrides,
  };
}

/** A lapsed session's navigation: a top-level document request carrying only a stale access cookie. */
function navigation(pathname: string, cookies = `${ACCESS_TOKEN_COOKIE}=stale`): EdgeContext {
  return makeContext(pathname, {
    headers: new Map([
      ["sec-fetch-dest", "document"],
      ["cookie", cookies],
    ]),
  });
}

describe("sessionRefreshFilter", () => {
  describe("match", () => {
    it("matches a document navigation that carries an access cookie", () => {
      expect(sessionRefreshFilter.match(navigation("/en/home"))).toBe(true);
    });

    it("ignores a non-GET request", () => {
      expect(sessionRefreshFilter.match({ ...navigation("/en/home"), method: "POST" })).toBe(false);
    });

    it("ignores a request that is not a top-level document navigation", () => {
      // An RSC payload fetch or an asset request heals itself client-side; only a navigation has no
      // session cookie on it and therefore no other remedy.
      expect(
        sessionRefreshFilter.match(
          makeContext("/en/home", {
            headers: new Map([
              ["sec-fetch-dest", "empty"],
              ["cookie", `${ACCESS_TOKEN_COOKIE}=stale`],
            ]),
          }),
        ),
      ).toBe(false);
    });

    it("ignores /api paths and /auth, so the hop cannot recurse into itself", () => {
      for (const pathname of ["/api/viewer", "/api/payments/checkout", "/auth", "/auth/bounce"]) {
        expect(sessionRefreshFilter.match(navigation(pathname))).toBe(false);
      }
    });

    it("ignores a guest, who has no access cookie and nothing to rotate", () => {
      expect(sessionRefreshFilter.match(navigation("/en/home", "okkhor_theme=dark"))).toBe(false);
    });

    it("ignores a navigation already marked by the hop, so a rejected token cannot loop", () => {
      expect(
        sessionRefreshFilter.match(
          navigation("/en/home", `${ACCESS_TOKEN_COOKIE}=stale; ${AUTH_HOP_COOKIE}=1`),
        ),
      ).toBe(false);
    });
  });

  describe("run", () => {
    it("leaves a still-valid access token alone", async () => {
      const token = await signAccessToken(member, "session-1", "member", []);
      const ctx = navigation("/en/home", `${ACCESS_TOKEN_COOKIE}=${token}`);

      await expect(sessionRefreshFilter.run(ctx)).resolves.toBeUndefined();
    });

    it("routes a lapsed access token through the refresh hop with the destination", async () => {
      const outcome = await sessionRefreshFilter.run(navigation("/en/home"));

      expect(outcome).toMatchObject({
        kind: "respond",
        response: {
          status: 307,
          redirectTo: "https://okkhor.io/api/auth/refresh?next=%2Fen%2Fhome",
        },
      });
    });

    it("carries the query string through to `next`", async () => {
      const outcome = await sessionRefreshFilter.run({
        ...navigation("/en/library"),
        search: "?page=2",
      });

      if (!outcome || outcome.kind !== "respond") throw new Error("expected a redirect outcome");
      expect(outcome.response.redirectTo).toBe(
        "https://okkhor.io/api/auth/refresh?next=%2Fen%2Flibrary%3Fpage%3D2",
      );
    });

    it("marks the hop with a short-lived one-shot cookie so the browser may refresh only once", async () => {
      const outcome = await sessionRefreshFilter.run(navigation("/en/home"));

      if (!outcome || outcome.kind !== "respond") throw new Error("expected a redirect outcome");
      expect(outcome.response.headers?.["Set-Cookie"]).toContain(`${AUTH_HOP_COOKIE}=1`);
      expect(outcome.response.headers?.["Set-Cookie"]).toContain("Max-Age=30");
    });
  });
});
