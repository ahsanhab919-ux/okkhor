// @vitest-environment node
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { SESSION_COOKIE_NAME } from "@/src/modules/platform/domain/session-cookie";
import { decide } from "@/workers/page-edge/src/routing";

/**
 * Personalization by routing (`cacheable-public-surface.md` §7.2) only works while the cookie the app
 * writes is byte-identical to the name the page edge looks for. Two hand-written copies did drift —
 * the Worker looked for a name the app never set — which silently disabled the whole mechanism. These
 * tests fail the moment the two sides disagree again.
 */
describe("session cookie contract (app ↔ page edge)", () => {
  it("sets the access-token cookie under the name the edge detects", () => {
    expect(ACCESS_TOKEN_COOKIE).toBe(SESSION_COOKIE_NAME);
  });

  it("pins the agreed name so a rename cannot silently disable personalization", () => {
    expect(SESSION_COOKIE_NAME).toBe("okkhor_access");
  });

  it("routes a request carrying the app's session cookie to the dynamic origin", () => {
    const cookieHeader = `${ACCESS_TOKEN_COOKIE}=token-value; okkhor_refresh=refresh-value`;
    const hasSessionCookie = cookieHeader
      .split(";")
      .some((part) => part.trim().startsWith(`${SESSION_COOKIE_NAME}=`));

    expect(hasSessionCookie).toBe(true);
    expect(decide("/en/scholars", hasSessionCookie, { HOME_PATH: "/home", MEMBER_TOPICS_PATH: "/topics/community" })).toEqual({
      kind: "origin",
    });
  });

  it("binds the worker's SESSION_COOKIE_NAME from the shared module, never a literal", () => {
    const config = readFileSync(resolve(process.cwd(), "workers/page-edge/cloudflare.config.ts"), "utf8");

    expect(config).toMatch(/SESSION_COOKIE_NAME:\s*bindings\.text\(SESSION_COOKIE_NAME\)/);
    expect(config).not.toMatch(/okkhor_access_token/);
  });
});
