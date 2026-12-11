// @vitest-environment node
import type { IncrementalCacheValue } from "next/dist/server/response-cache/types";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  getMemoryObjectStore,
  resetMemoryObjectStoreForTesting,
} from "@/src/modules/media/infrastructure/memory-object-store";
import IncrementalCacheHandler, {
  cacheHandlerInternals,
} from "@/src/modules/platform/infrastructure/cache-handler/incremental-cache-handler";

const handler = new IncrementalCacheHandler();

/** A minimal App Router value; the handler only needs `kind` + `headers` to be JSON-safe. */
function pageValue(headers: Record<string, string> = {}): IncrementalCacheValue {
  return { kind: "APP_PAGE", html: "<h1>ok</h1>", headers } as unknown as IncrementalCacheValue;
}

describe("incremental cache handler", () => {
  const originalMediaDriver = process.env.MEDIA_OBJECT_DRIVER;

  beforeEach(() => {
    // Force the memory object store, so the blob half of the handler is deterministic (§6.2 fallback
    // is what production uses when R2 is absent, but tests must not depend on that resolution).
    process.env.MEDIA_OBJECT_DRIVER = "memory";
    resetMemoryObjectStoreForTesting();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    resetMemoryObjectStoreForTesting();

    if (originalMediaDriver === undefined) {
      delete process.env.MEDIA_OBJECT_DRIVER;
    } else {
      process.env.MEDIA_OBJECT_DRIVER = originalMediaDriver;
    }
  });

  it("round-trips a value through set then get with a millisecond lastModified", async () => {
    await handler.set("page:/en", pageValue());

    const entry = await handler.get("page:/en");

    expect(entry?.value).toEqual(pageValue());
    expect(typeof entry?.lastModified).toBe("number");
    // Milliseconds since the epoch, so Next can derive `revalidateAfter` from it.
    expect(entry!.lastModified).toBeGreaterThan(1_600_000_000_000);
  });

  it("round-trips the binary fields Next stores on a cached page", async () => {
    // The exact shapes a JSON round-trip destroyed: `rscData` (Buffer) became a plain object and
    // `segmentData` (Map) became `{}`, which made a cached page 500 when served to an RSC request.
    const value = {
      kind: "APP_PAGE",
      html: "<h1>ok</h1>",
      rscData: Buffer.from([0, 1, 2, 255]),
      segmentData: new Map([["/segment", Buffer.from([9, 8, 7])]]),
      headers: {},
    } as unknown as IncrementalCacheValue;

    await handler.set("page:/en/binary", value);

    const entry = await handler.get("page:/en/binary");
    const roundTripped = entry?.value as { rscData: unknown; segmentData: unknown };

    expect(entry?.value).toEqual(value);
    expect(Buffer.isBuffer(roundTripped.rscData)).toBe(true);
    expect(roundTripped.segmentData).toBeInstanceOf(Map);
  });

  it("misses when nothing was stored", async () => {
    expect(await handler.get("page:/missing")).toBeNull();
  });

  it("ignores a null write", async () => {
    await handler.set("page:/null", null);

    expect(await handler.get("page:/null")).toBeNull();
  });

  it("revalidateTag evicts every key that carried the tag (array form)", async () => {
    await handler.set(
      "page:/a",
      pageValue({ "x-next-cache-tags": "taxonomy:tag:climate,list:archive" }),
    );
    expect(await handler.get("page:/a")).not.toBeNull();

    await handler.revalidateTag(["taxonomy:tag:climate"]);

    expect(await handler.get("page:/a")).toBeNull();
  });

  it("revalidateTag also accepts the single-string form", async () => {
    await handler.set("page:/b", pageValue({ "x-next-cache-tags": "item:42" }));

    await handler.revalidateTag("item:42");

    expect(await handler.get("page:/b")).toBeNull();
  });

  it("fails open to a miss when the blob store throws", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(getMemoryObjectStore(), "getObject").mockRejectedValue(new Error("R2 unavailable"));

    expect(await handler.get("page:/boom")).toBeNull();
  });

  it("does not cache (but does not throw) when the blob store's write fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(getMemoryObjectStore(), "putObject").mockRejectedValue(new Error("R2 unavailable"));

    await expect(handler.set("page:/write-fail", pageValue())).resolves.toBeUndefined();
  });
});

describe("tagsFromValue", () => {
  it("reads FETCH tags from the value", () => {
    const value = { kind: "FETCH", tags: ["a", "b"] } as unknown as IncrementalCacheValue;

    expect(cacheHandlerInternals.tagsFromValue(value)).toEqual(["a", "b"]);
  });

  it("recovers response tags from the x-next-cache-tags header", () => {
    const value = pageValue({ "x-next-cache-tags": "a, b ,c" });

    expect(cacheHandlerInternals.tagsFromValue(value)).toEqual(["a", "b", "c"]);
  });

  it("returns an empty array when a value carries no tags", () => {
    expect(cacheHandlerInternals.tagsFromValue(pageValue())).toEqual([]);
  });
});
