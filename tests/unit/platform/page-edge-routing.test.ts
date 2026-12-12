import { describe, expect, it } from "vitest";

import { decide } from "@/workers/page-edge/src/routing";

const env = { HOME_PATH: "/library", MEMBER_TOPICS_PATH: "/topics/community" };

describe("page-edge routing", () => {
  it("serves the artifact to an anonymous document request", () => {
    expect(decide("/en/scholars", false, env)).toEqual({ kind: "serve-artifact" });
  });

  it("sends an RSC request to origin even without a session cookie", () => {
    // The artifact is the HTML document; serving it to `RSC: 1` breaks the router's flight decode.
    expect(decide("/en/scholars", false, env, true)).toEqual({ kind: "origin" });
  });

  it("sends an RSC request to origin even with a session cookie", () => {
    expect(decide("/en/scholars", true, env, true)).toEqual({ kind: "origin" });
  });

  it("redirects a cookie-bearing root request to the member home", () => {
    expect(decide("/en", true, env)).toEqual({ kind: "redirect", to: "/en/library" });
    expect(decide("/en/", true, env)).toEqual({ kind: "redirect", to: "/en/library" });
  });

  it("redirects a cookie-bearing site root to the member home", () => {
    expect(decide("/", true, env)).toEqual({ kind: "redirect", to: "/library" });
  });

  it("redirects a cookie-bearing Bangla root to the Bangla member home", () => {
    expect(decide("/bn", true, env)).toEqual({ kind: "redirect", to: "/bn/library" });
  });

  it("redirects a cookie-bearing topics request to the member topics page", () => {
    expect(decide("/en/topics", true, env)).toEqual({
      kind: "redirect",
      to: "/en/topics/community",
    });
  });

  it("sends a cookie-bearing non-root request to origin", () => {
    expect(decide("/en/scholars", true, env)).toEqual({ kind: "origin" });
  });

  it("does not mistake an unprefixed route for a locale root", () => {
    // Regression: `decide` used to read the first path segment as a locale, so a signed-in
    // `/archive` (a Lane C route, not a locale) was redirected to `/archive/home`, which matched
    // the archive detail route and rendered the not-found page.
    expect(decide("/archive", true, env)).toEqual({ kind: "origin" });
    expect(decide("/search", true, env)).toEqual({ kind: "origin" });
    expect(decide("/en/archive", true, env)).toEqual({ kind: "origin" });
  });

  it("still serves the artifact to an anonymous unprefixed route", () => {
    expect(decide("/archive", false, env)).toEqual({ kind: "serve-artifact" });
  });
});
