// @vitest-environment node
import { describe, expect, it } from "vitest";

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

describe("authGateFilter", () => {
  it("redirects a signed-out visitor from a protected path to /auth with the destination", async () => {
    const outcome = await authGateFilter.run(makeContext("/en/home"));

    expect(outcome).toMatchObject({
      kind: "respond",
      response: { status: 307, redirectTo: "https://okkhor.io/auth?next=%2Fen%2Fhome" },
    });
  });

  it("preserves a locale-prefixed path's locale in the okkhor_locale cookie (Q3)", async () => {
    const outcome = await authGateFilter.run(makeContext("/bn/community"));

    expect(outcome).toMatchObject({
      kind: "respond",
      response: {
        redirectTo: "https://okkhor.io/auth?next=%2Fbn%2Fcommunity",
        headers: { "Set-Cookie": expect.stringContaining("okkhor_locale=bn") },
      },
    });
  });

  it("leaves the visitor's language choice untouched for an unprefixed path", async () => {
    const outcome = await authGateFilter.run(makeContext("/home"));

    if (!outcome || outcome.kind !== "respond") throw new Error("expected a redirect outcome");
    expect(outcome.response.headers).toBeUndefined();
  });
});
