// @vitest-environment node
import { describe, expect, it } from "vitest";

import { ACCESS_TOKEN_COOKIE, OWNER_ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { signAccessToken } from "@/src/modules/identity/domain/auth-jwt";
import type { AccountKind, UserProfile } from "@/src/modules/identity/domain/auth-types";
import type { EdgeContext } from "@/src/modules/gateway/domain/edge-context";
import { authGateFilter } from "@/src/modules/gateway/filters/auth-gate-filter";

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

function profile(overrides: Partial<UserProfile> = {}): UserProfile {
  const stamp = "2026-12-06T00:00:00.000Z";

  return {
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
    ...overrides,
  };
}

const member = () => profile();
const scholar = () => profile({ id: "u-scholar", roles: ["learner", "scholar"] });
const admin = () => profile({ id: "u-admin", accountKind: "staff", staffTier: "admin", roles: [] });
const owner = () => profile({ id: "u-owner", accountKind: "staff", staffTier: "owner", roles: [] });

/** A signed-in request: the token is a real one, minted and then verified by the filter itself. */
async function signedIn(
  pathname: string,
  user: UserProfile,
  audience: AccountKind,
  scopes: string[] = [],
): Promise<EdgeContext> {
  const token = await signAccessToken(user, "session-1", audience, scopes);

  return makeContext(pathname, {
    headers: new Map([["cookie", `${ACCESS_TOKEN_COOKIE}=${token}`]]),
  });
}

/**
 * A signed-in owner request: the owner session writes a distinct cookie class (spec §4.3,
 * `okkhor_owner_access`), never the member/admin `okkhor_access`. The gate must honour it, or an
 * owner is seen as signed-out at `/owner` and bounced to the member sign-in.
 */
async function signedInViaOwnerCookie(
  pathname: string,
  user: UserProfile,
  audience: AccountKind,
  scopes: string[] = [],
): Promise<EdgeContext> {
  const token = await signAccessToken(user, "session-1", audience, scopes);

  return makeContext(pathname, {
    headers: new Map([["cookie", `${OWNER_ACCESS_TOKEN_COOKIE}=${token}`]]),
  });
}

/** Where the gate sent the request, or `undefined` when it let it through. */
async function destinationOf(ctx: EdgeContext): Promise<string | undefined> {
  const outcome = await authGateFilter.run(ctx);

  return outcome && outcome.kind === "respond" ? outcome.response.redirectTo : undefined;
}

describe("authGateFilter", () => {
  it("redirects a signed-out visitor from a protected path to /auth with the destination", async () => {
    const outcome = await authGateFilter.run(makeContext("/en/home"));

    expect(outcome).toMatchObject({
      kind: "respond",
      response: { status: 307, redirectTo: "https://okkhor.io/auth?next=%2Fen%2Fhome" },
    });
  });

  it("redirects a signed-out visitor from /owner and /owner/* to /auth/owner with next (Finding #1)", async () => {
    const rootOutcome = await authGateFilter.run(makeContext("/owner"));
    expect(rootOutcome).toMatchObject({
      kind: "respond",
      response: { status: 307, redirectTo: "https://okkhor.io/auth/owner?next=%2Fowner" },
    });

    const nestedOutcome = await authGateFilter.run(
      makeContext("/owner/staff", { search: "?tab=audit" }),
    );
    expect(nestedOutcome).toMatchObject({
      kind: "respond",
      response: {
        status: 307,
        redirectTo: "https://okkhor.io/auth/owner?next=%2Fowner%2Fstaff%3Ftab%3Daudit",
      },
    });
  });

  it("redirects a signed-out visitor from /admin-console and /admin to /auth/admin with next (Finding #1)", async () => {
    const consoleOutcome = await authGateFilter.run(makeContext("/admin-console"));
    expect(consoleOutcome).toMatchObject({
      kind: "respond",
      response: { status: 307, redirectTo: "https://okkhor.io/auth/admin?next=%2Fadmin-console" },
    });

    const adminOutcome = await authGateFilter.run(makeContext("/admin"));
    expect(adminOutcome).toMatchObject({
      kind: "respond",
      response: { status: 307, redirectTo: "https://okkhor.io/auth/admin?next=%2Fadmin" },
    });

    const adminNestedOutcome = await authGateFilter.run(makeContext("/admin/users"));
    expect(adminNestedOutcome).toMatchObject({
      kind: "respond",
      response: { status: 307, redirectTo: "https://okkhor.io/auth/admin?next=%2Fadmin%2Fusers" },
    });
  });

  it("redirects an invalid token on /owner and /admin-console to their respective staff portals", async () => {
    const badOwner = await authGateFilter.run(
      makeContext("/owner", {
        headers: new Map([["cookie", `${OWNER_ACCESS_TOKEN_COOKIE}=not-a-jwt`]]),
      }),
    );
    expect(badOwner).toMatchObject({
      kind: "respond",
      response: { status: 307, redirectTo: "https://okkhor.io/auth/owner?next=%2Fowner" },
    });

    const badAdmin = await authGateFilter.run(
      makeContext("/admin-console", {
        headers: new Map([["cookie", `${ACCESS_TOKEN_COOKIE}=not-a-jwt`]]),
      }),
    );
    expect(badAdmin).toMatchObject({
      kind: "respond",
      response: { status: 307, redirectTo: "https://okkhor.io/auth/admin?next=%2Fadmin-console" },
    });
  });

  it("preserves a locale-prefixed path's locale in the okkhor_locale cookie (Q3)", async () => {
    const outcome = await authGateFilter.run(makeContext("/bn/search"));

    expect(outcome).toMatchObject({
      kind: "respond",
      response: {
        redirectTo: "https://okkhor.io/auth?next=%2Fbn%2Fsearch",
        headers: { "Set-Cookie": expect.stringContaining("okkhor_locale=bn") },
      },
    });
  });

  it("leaves the community, category, and scholar-verify surfaces open to an anonymous reader", () => {
    // Reading is view-open; the edge `match` is what decides whether the gate applies at all. Writes
    // stay gated independently at the API edge — `resolveCommunityActor` (post/comment/vote/save) and
    // `resolveVerificationActor` (submit an application) each reject a missing session (401).
    for (const pathname of [
      "/en/community",
      "/community/t1",
      "/bn/categories/History%20of%20Science",
      "/en/scholar-verify",
      "/scholar-verify",
    ]) {
      expect(authGateFilter.match(makeContext(pathname))).toBe(false);
    }

    // A genuinely protected path still matches, so the gate has not been widened.
    expect(authGateFilter.match(makeContext("/en/home"))).toBe(true);
  });

  it("leaves the visitor's language choice untouched for an unprefixed path", async () => {
    const outcome = await authGateFilter.run(makeContext("/home"));

    if (!outcome || outcome.kind !== "respond") throw new Error("expected a redirect outcome");
    expect(outcome.response.headers).toBeUndefined();
  });

  describe("the audience matrix (spec §4.2)", () => {
    it("admits a member session to a member route", async () => {
      await expect(
        authGateFilter.run(await signedIn("/home", member(), "member")),
      ).resolves.toBeUndefined();
    });

    it("admits a scholar to the creator surface", async () => {
      await expect(
        authGateFilter.run(await signedIn("/scholar-os", scholar(), "member")),
      ).resolves.toBeUndefined();
    });

    it("admits the verify screen to an unverified member", async () => {
      const unverified = profile({ emailVerifiedAt: undefined });

      await expect(
        authGateFilter.run(await signedIn("/auth/verify", unverified, "member")),
      ).resolves.toBeUndefined();
    });

    it("admits a staff session to the console", async () => {
      await expect(
        authGateFilter.run(await signedIn("/admin-console", admin(), "staff", ["content-review"])),
      ).resolves.toBeUndefined();
    });

    it("admits the owner to /owner", async () => {
      await expect(
        authGateFilter.run(await signedIn("/owner", owner(), "staff")),
      ).resolves.toBeUndefined();
    });

    it("admits the owner to the console as well — the owner holds every scope", async () => {
      await expect(
        authGateFilter.run(await signedIn("/admin-console", owner(), "staff")),
      ).resolves.toBeUndefined();
    });

    it("admits the owner to /owner when the session sits in the owner cookie class (spec §4.3)", async () => {
      await expect(
        authGateFilter.run(await signedInViaOwnerCookie("/owner", owner(), "staff")),
      ).resolves.toBeUndefined();
    });

    it("admits the owner to the console from the owner cookie class too", async () => {
      await expect(
        authGateFilter.run(await signedInViaOwnerCookie("/admin-console", owner(), "staff")),
      ).resolves.toBeUndefined();
    });

    it("sends an owner whose session is the owner cookie class off a member route to /owner", async () => {
      expect(await destinationOf(await signedInViaOwnerCookie("/home", owner(), "staff"))).toBe(
        "https://okkhor.io/owner",
      );
    });

    it("does not widen access: a member cookie presented at /owner still goes to /home", async () => {
      expect(await destinationOf(await signedInViaOwnerCookie("/owner", member(), "member"))).toBe(
        "https://okkhor.io/home",
      );
    });

    it("sends a member session at the console to /home", async () => {
      expect(await destinationOf(await signedIn("/admin-console", member(), "member"))).toBe(
        "https://okkhor.io/home",
      );
    });

    it("sends a member session at /owner to /home", async () => {
      expect(await destinationOf(await signedIn("/owner", member(), "member"))).toBe(
        "https://okkhor.io/home",
      );
    });

    it("sends a staff session on a member route to the console", async () => {
      expect(await destinationOf(await signedIn("/home", admin(), "staff"))).toBe(
        "https://okkhor.io/admin-console",
      );
    });

    it("sends a staff session off the creator surface — staff are not creators (spec §5)", async () => {
      expect(await destinationOf(await signedIn("/scholar-os", admin(), "staff"))).toBe(
        "https://okkhor.io/admin-console",
      );
    });

    it("sends an admin at /owner to the console — the owner area is never open to an admin", async () => {
      expect(await destinationOf(await signedIn("/owner", admin(), "staff"))).toBe(
        "https://okkhor.io/admin-console",
      );
    });

    it("sends the owner on a member route to /owner", async () => {
      expect(await destinationOf(await signedIn("/home", owner(), "staff"))).toBe(
        "https://okkhor.io/owner",
      );
    });

    it("keeps a locale prefix when it sends a member session home", async () => {
      expect(await destinationOf(await signedIn("/bn/admin-console", member(), "member"))).toBe(
        "https://okkhor.io/bn/home",
      );
    });

    it("never sends a wrong-area session back to /auth", async () => {
      const destination = await destinationOf(await signedIn("/admin-console", member(), "member"));

      expect(destination).not.toContain("/auth");
    });

    it("admits a dual-cookie Owner (holding both member and owner cookies) to /admin-console, /owner, and /home (P1 #3)", async () => {
      const memberJwt = await signAccessToken(member(), "s-member", "member", []);
      const ownerJwt = await signAccessToken(owner(), "s-owner", "staff", []);
      const dualCookie = `${ACCESS_TOKEN_COOKIE}=${memberJwt}; ${OWNER_ACCESS_TOKEN_COOKIE}=${ownerJwt}`;

      await expect(
        authGateFilter.run(makeContext("/admin-console", { headers: new Map([["cookie", dualCookie]]) })),
      ).resolves.toBeUndefined();
      await expect(
        authGateFilter.run(makeContext("/owner", { headers: new Map([["cookie", dualCookie]]) })),
      ).resolves.toBeUndefined();
      await expect(
        authGateFilter.run(makeContext("/home", { headers: new Map([["cookie", dualCookie]]) })),
      ).resolves.toBeUndefined();
    });

    it("falls back to a valid admin cookie on /admin-console if the owner cookie is invalid (P1 #3)", async () => {
      const adminJwt = await signAccessToken(admin(), "s-admin", "staff", ["content-review"]);
      const cookie = `${OWNER_ACCESS_TOKEN_COOKIE}=expired-or-corrupt; ${ACCESS_TOKEN_COOKIE}=${adminJwt}`;

      await expect(
        authGateFilter.run(makeContext("/admin-console", { headers: new Map([["cookie", cookie]]) })),
      ).resolves.toBeUndefined();
    });
  });
});
