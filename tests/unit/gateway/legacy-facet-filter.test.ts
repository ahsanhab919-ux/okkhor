// @vitest-environment node
import { describe, expect, it } from "vitest";

import { runEdgePipeline } from "@/src/modules/gateway/application/edge-pipeline";
import type { EdgeContext, EdgeOutcome } from "@/src/modules/gateway/domain/edge-context";
import { legacyFacetFilter } from "@/src/modules/gateway/filters/legacy-facet-filter";
import { localeRewriteFilter } from "@/src/modules/gateway/filters/locale-rewrite-filter";

function makeContext(pathname: string, search = ""): EdgeContext {
  return {
    method: "GET",
    pathname,
    search,
    host: "okkhor.io",
    origin: "https://okkhor.io",
    headers: new Map(),
    clientIp: "1.2.3.4",
    forwardedRequestHeaders: {},
    responseHeaders: {},
    meta: {},
    requestId: "req-42",
  };
}

async function redirectFor(
  pathname: string,
  search = "",
): Promise<{ kind: "respond"; response: { status?: number; redirectTo?: string } }> {
  const outcome: EdgeOutcome = await runEdgePipeline(makeContext(pathname, search), [
    legacyFacetFilter,
  ]);

  if (outcome.kind !== "respond") {
    throw new Error(`expected a redirect, got ${outcome.kind}`);
  }

  return outcome;
}

describe("legacyFacetFilter", () => {
  it("is a pre filter placed after authGate", () => {
    expect(legacyFacetFilter.phase).toBe("pre");
    expect(legacyFacetFilter.order).toBe(45);
    expect(legacyFacetFilter.name).toBe("legacyFacet");
  });

  it.each([
    ["/archive", "?tag=climate", "https://okkhor.io/archive/tag/climate"],
    ["/archive", "?discipline=oceanography", "https://okkhor.io/archive/discipline/oceanography"],
    ["/learning", "?level=hsc", "https://okkhor.io/learning/hsc"],
  ])("moves the legacy query facet %s%s into the path", async (pathname, search, expected) => {
    const outcome = await redirectFor(pathname, search);

    expect(outcome.response.status).toBe(307);
    expect(outcome.response.redirectTo).toBe(expected);
  });

  it("preserves the locale prefix when rewriting a facet", async () => {
    const outcome = await redirectFor("/bn/learning", "?level=hsc");

    expect(outcome.response.status).toBe(307);
    expect(outcome.response.redirectTo).toBe("https://okkhor.io/bn/learning/hsc");
  });

  it("percent-encodes a facet value with spaces", async () => {
    const outcome = await redirectFor("/archive", "?tag=climate%20change");

    expect(outcome.response.redirectTo).toBe("https://okkhor.io/archive/tag/climate%20change");
  });

  it("carries the remaining query parameters through", async () => {
    const outcome = await redirectFor("/archive", "?tag=climate&sort=oldest");

    expect(outcome.response.redirectTo).toBe("https://okkhor.io/archive/tag/climate?sort=oldest");
  });

  it("redirects the consolidated /content catalogue to /archive with a 308", async () => {
    const outcome = await redirectFor("/en/content");

    expect(outcome.response.status).toBe(308);
    expect(outcome.response.redirectTo).toBe("https://okkhor.io/en/archive");
  });

  it("redirects the retired /episodes catalogue to /archive with a 308", async () => {
    const outcome = await redirectFor("/en/episodes");

    expect(outcome.response.status).toBe(308);
    expect(outcome.response.redirectTo).toBe("https://okkhor.io/en/archive");
  });

  it("forwards the query parameters of the /episodes move", async () => {
    const outcome = await redirectFor("/bn/episodes", "?sort=oldest");

    expect(outcome.response.status).toBe(308);
    expect(outcome.response.redirectTo).toBe("https://okkhor.io/bn/archive?sort=oldest");
  });

  it("leaves the /episodes/{id} deep-link shim to the app", async () => {
    const outcome = await runEdgePipeline(
      makeContext("/en/episodes/2b3c4d5e-6f70-4a81-9b02-c3d4e5f60718"),
      [legacyFacetFilter],
    );

    expect(outcome.kind).toBe("continue");
  });

  it("forwards the query parameters of the /content move", async () => {
    const outcome = await redirectFor("/content", "?tag=climate");

    expect(outcome.response.status).toBe(308);
    expect(outcome.response.redirectTo).toBe("https://okkhor.io/archive?tag=climate");
  });

  it.each([
    ["/archive", ""],
    ["/archive", "?sort=oldest"],
    ["/learning", ""],
    ["/learning", "?level="],
    ["/topics", ""],
    ["/en/news", ""],
  ])("does not match the non-legacy path %s%s", async (pathname, search) => {
    const outcome = await runEdgePipeline(makeContext(pathname, search), [legacyFacetFilter]);

    expect(outcome.kind).toBe("continue");
  });

  it("rewrites an unprefixed legacy /content through the locale filter first", async () => {
    // The pipeline sorts by order, so localeRewrite (40) supplies `/en` before legacyFacet (45)
    // sees the request — an unprefixed `/content` link still lands on the prefixed `/en/archive`.
    const outcome = await runEdgePipeline(makeContext("/content"), [
      legacyFacetFilter,
      localeRewriteFilter,
    ]);

    expect(outcome.kind).toBe("respond");
    if (outcome.kind === "respond") {
      expect(outcome.response.redirectTo).toBe("https://okkhor.io/en/archive");
    }
  });
});
