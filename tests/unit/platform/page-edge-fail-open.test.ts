import { afterEach, describe, expect, it, vi } from "vitest";

import { responseWithHeader, serveWithOriginFallback } from "@/workers/page-edge/src/fail-open";

describe("page-edge origin fallback", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("serves an artifact without calling the origin", async () => {
    const response = new Response("cached page");
    const fetchOrigin = vi.fn(async () => new Response("origin page"));

    const result = await serveWithOriginFallback(
      { pathname: "/en/scholars", lane: "A" },
      async () => ({ response, status: "MISS" }),
      fetchOrigin,
    );

    expect(result).toEqual({ kind: "edge", response, status: "MISS" });
    expect(fetchOrigin).not.toHaveBeenCalled();
  });

  it("uses the origin when no artifact exists", async () => {
    const response = new Response("origin page");
    const fetchOrigin = vi.fn(async () => response);

    const result = await serveWithOriginFallback(
      { pathname: "/en/scholars", lane: "A" },
      async () => undefined,
      fetchOrigin,
    );

    expect(result).toEqual({ kind: "origin", response });
    expect(fetchOrigin).toHaveBeenCalledOnce();
  });

  it("logs a sanitized edge error and falls back to the origin", async () => {
    const response = new Response("origin page");
    const fetchOrigin = vi.fn(async () => response);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});

    const result = await serveWithOriginFallback(
      { pathname: "/en/scholars", lane: "A" },
      async () => {
        throw new Error("R2 read failed");
      },
      fetchOrigin,
    );

    expect(result).toEqual({ kind: "origin", response });
    expect(fetchOrigin).toHaveBeenCalledOnce();
    expect(log).toHaveBeenCalledWith("[page-edge] Artifact delivery failed; falling back to origin.", {
      route: "/en/scholars",
      lane: "A",
      error: "Error",
    });
  });

  it("logs the route family and error class, never the id-bearing path or error message", async () => {
    const fetchOrigin = vi.fn(async () => new Response("origin page"));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});

    await serveWithOriginFallback(
      { pathname: "/en/content/brief-9f3c-secret", lane: "B" },
      async () => {
        throw new Error("R2 read failed for brief-9f3c-secret");
      },
      fetchOrigin,
    );

    expect(log).toHaveBeenCalledWith("[page-edge] Artifact delivery failed; falling back to origin.", {
      route: "/en/content",
      lane: "B",
      error: "Error",
    });
    expect(JSON.stringify(log.mock.calls)).not.toContain("brief-9f3c-secret");
  });

  it("does not hide failures from the origin fallback", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(
      serveWithOriginFallback(
        { pathname: "/en/scholars", lane: "A" },
        async () => {
          throw new Error("R2 read failed");
        },
        async () => {
          throw new Error("origin failed");
        },
      ),
    ).rejects.toThrow("origin failed");
    expect(log).toHaveBeenCalledOnce();
  });

  it("adds headers by copying immutable response headers", () => {
    const original = Response.redirect("https://example.com/page", 307);

    expect(() => original.headers.set("x-test", "mutate")).toThrow();

    const updated = responseWithHeader(original, "x-ok-cache", "A; HIT");

    expect(updated.status).toBe(307);
    expect(updated.headers.get("location")).toBe("https://example.com/page");
    expect(updated.headers.get("x-ok-cache")).toBe("A; HIT");
    expect(original.headers.get("x-ok-cache")).toBeNull();
  });
});
