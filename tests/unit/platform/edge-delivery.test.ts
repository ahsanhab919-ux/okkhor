// @vitest-environment node
import type { IncrementalCacheValue } from "next/dist/server/response-cache/types";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  getMemoryObjectStore,
  resetMemoryObjectStoreForTesting,
} from "@/src/modules/media/infrastructure/memory-object-store";
import {
  DELIVERY_PREFIX,
  deliveryObjectKey,
  pagePathnameFromCacheKey,
} from "@/src/modules/platform/domain/edge-delivery";
import IncrementalCacheHandler from "@/src/modules/platform/infrastructure/cache-handler/incremental-cache-handler";

const handler = new IncrementalCacheHandler();

const ARCHIVE_CACHE_KEY = "/route-cache/APP_PAGE/abc123deadbeef/$/en/archive";

/** A minimal App Router page value; `html` is what the delivery artifact carries. */
function pageValue(html: string, extra: Partial<{ status: number; tags: string }> = {}): IncrementalCacheValue {
  return {
    kind: "APP_PAGE",
    html,
    headers: extra.tags ? { "x-next-cache-tags": extra.tags } : {},
    status: extra.status,
  } as unknown as IncrementalCacheValue;
}

describe("pagePathnameFromCacheKey", () => {
  it("recovers the page path from the route-cache key's $ segment", () => {
    expect(pagePathnameFromCacheKey(ARCHIVE_CACHE_KEY)).toBe("/en/archive");
  });

  it("recovers the root page path (the segment after $ is empty)", () => {
    expect(pagePathnameFromCacheKey("/route-cache/APP_PAGE/abc123deadbeef/$/")).toBe("/");
  });

  it("rejects a key that is not a route-cache key, or carries no delimiter", () => {
    expect(pagePathnameFromCacheKey("page:/en")).toBeUndefined();
    expect(pagePathnameFromCacheKey("/route-cache/APP_PAGE/abc123deadbeef")).toBeUndefined();
  });
});

describe("deliveryObjectKey", () => {
  it("prefixes the page path with the reserved delivery prefix", () => {
    expect(deliveryObjectKey("/en/archive")).toBe(`${DELIVERY_PREFIX}/en/archive`);
  });

  it("maps the root page to one object, not a prefix", () => {
    expect(deliveryObjectKey("/")).toBe(`${DELIVERY_PREFIX}/index`);
    expect(deliveryObjectKey("")).toBe(`${DELIVERY_PREFIX}/index`);
  });
});

describe("the delivery artifact write", () => {
  const originalMediaDriver = process.env.MEDIA_OBJECT_DRIVER;

  beforeEach(() => {
    process.env.MEDIA_OBJECT_DRIVER = "memory";
    resetMemoryObjectStoreForTesting();
  });

  afterEach(() => {
    resetMemoryObjectStoreForTesting();

    if (originalMediaDriver === undefined) {
      delete process.env.MEDIA_OBJECT_DRIVER;
    } else {
      process.env.MEDIA_OBJECT_DRIVER = originalMediaDriver;
    }
  });

  it("writes the raw page HTML on set and removes it on revalidateTag", async () => {
    await handler.set(ARCHIVE_CACHE_KEY, pageValue("<h1>archive</h1>", { tags: "list:archive" }));

    const stored = await getMemoryObjectStore().getObject(deliveryObjectKey("/en/archive"));
    expect(stored && new TextDecoder().decode(stored.bytes)).toBe("<h1>archive</h1>");

    await handler.revalidateTag(["list:archive"]);

    expect(getMemoryObjectStore().has(deliveryObjectKey("/en/archive"))).toBe(false);
  });

  it("does not write an artifact for a non-200 page body", async () => {
    await handler.set(ARCHIVE_CACHE_KEY, pageValue("<h1>gone</h1>", { status: 404 }));

    expect(getMemoryObjectStore().has(deliveryObjectKey("/en/archive"))).toBe(false);
  });

  it("does not write an artifact for a key that is not a route-cache key", async () => {
    await handler.set("page:/en", pageValue("<h1>nope</h1>"));

    expect(getMemoryObjectStore().has(deliveryObjectKey("/en"))).toBe(false);
  });
});
