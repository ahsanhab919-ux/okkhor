import { deserialize, serialize } from "node:v8";

import type { IncrementalCacheValue } from "next/dist/server/response-cache/types";

import { deliveryObjectKey, pagePathnameFromCacheKey } from "@/src/modules/platform/domain/edge-delivery";

import { createCacheBlobStore } from "./blob-store";
import { createCacheTagStore } from "./redis-cache-store";

/**
 * The custom incremental cache handler (`cacheable-public-surface.md` §6.1). Next instantiates this
 * class once per server process (`new CurCacheHandler(ctx)`) and routes every ISR read/write/tag
 * through it; ISR HTML is Next's own bytes, relocated to R2, so there is no second renderer.
 *
 * It composes two stores: R2 for artifact bytes and Redis for tags/metadata. Redis also holds the
 * per-key tag set that is the reverse index the Phase 5 purge resolves keys from.
 *
 * It **fails open** (§6.2): any store error is logged and the read reports a miss, so R2 or Redis
 * being unavailable degrades to uncached rendering rather than a cache outage.
 *
 * Contract details for the pinned version (Next 15.5.29), confirmed against
 * `next/dist/server/lib/incremental-cache/index.js` and the bundled `file-system-cache.js`:
 * - `get(key, ctx)` returns `{ value, lastModified } | null`; `lastModified` is **milliseconds**
 *   since the epoch, and Next derives `revalidateAfter`/`isStale` from it, so the handler never
 *   decides staleness itself.
 * - `set(key, data, ctx)` receives the whole `IncrementalCacheValue`. Response contexts carry no
 *   tags — an App Router page's tags live in the value's `x-next-cache-tags` header — while FETCH
 *   values carry `tags` on the value.
 * - `revalidateTag(tags)` is forwarded an **array** of tags, and the request-scoped lifecycle hook
 *   is `resetRequestCache()`, not `reset()`.
 * - The stored entry is `v8.serialize`d, not JSON. Next's `IncrementalCacheValue` carries binary —
 *   `rscData`/`body`/`buffer` Buffers and a `segmentData` `Map` — which `JSON.stringify` destroys
 *   (a `Buffer` becomes a plain object, a `Map` becomes `{}`). Losing `rscData` made a cached page
 *   500 when served to an RSC request (`TypeError: a.pipeTo is not a function`). `v8` round-trips
 *   both exactly, and a decode failure reports a miss (fail-open), so the format change is safe
 *   across a rolling deploy.
 */
const NEXT_CACHE_TAGS_HEADER = "x-next-cache-tags";

type StoredEntry = { value: IncrementalCacheValue; lastModified: number };

const blobStore = createCacheBlobStore();
const tagStore = createCacheTagStore();

/** Recovers the tags a stored value holds: FETCH values carry `tags`, responses carry a header. */
function tagsFromValue(value: IncrementalCacheValue): string[] {
  // Only FETCH values carry `tags`, and only response values carry `headers`; casting once reads both
  // off the union member that has them without narrowing every kind.
  const record = value as { tags?: string[]; headers?: Record<string, string | string[] | undefined> };

  if (Array.isArray(record.tags)) {
    return record.tags;
  }

  const header = record.headers?.[NEXT_CACHE_TAGS_HEADER];
  const raw = Array.isArray(header) ? header.join(",") : header;

  return typeof raw === "string" && raw.length > 0 ? raw.split(",").map((tag) => tag.trim()).filter(Boolean) : [];
}

const DELIVERY_CONTENT_TYPE = "text/html; charset=utf-8";

/** Writes the raw HTML artifact the edge streams; a no-op for anything that is not a page body. */
async function writeDeliveryArtifact(cacheKey: string, data: IncrementalCacheValue): Promise<void> {
  if (data.kind !== "APP_PAGE" || typeof data.html !== "string") return;
  if (data.status !== undefined && data.status !== 200) return;

  const pagePathname = pagePathnameFromCacheKey(cacheKey);
  if (pagePathname === undefined) return;

  await blobStore.putDelivery(
    deliveryObjectKey(pagePathname),
    new TextEncoder().encode(data.html),
    DELIVERY_CONTENT_TYPE,
  );
}

export default class IncrementalCacheHandler {
  async get(cacheKey: string): Promise<StoredEntry | null> {
    try {
      const blob = await blobStore.get(cacheKey);
      if (!blob) {
        return null;
      }

      // `v8.deserialize` restores the binary fields (`rscData`/`segmentData`/`body`/`buffer`) a JSON
      // round-trip would corrupt; foreign or legacy bytes throw, and the catch reports a miss.
      const entry = deserialize(blob.bytes) as StoredEntry;
      if (!entry || typeof entry.lastModified !== "number") {
        return null;
      }

      return { value: entry.value, lastModified: entry.lastModified };
    } catch (error) {
      console.error("[cache-handler] get failed; falling back to an uncached render.", error);
      return null;
    }
  }

  async set(cacheKey: string, data: IncrementalCacheValue | null): Promise<void> {
    if (!data) {
      return;
    }

    try {
      const lastModified = Date.now();
      const bytes = serialize({ value: data, lastModified } satisfies StoredEntry);
      await blobStore.put(cacheKey, bytes, "application/octet-stream");

      const tags = tagsFromValue(data);
      await tagStore.setMetadata(cacheKey, { lastModified, tags });
      await tagStore.setTags(cacheKey, tags);
      await writeDeliveryArtifact(cacheKey, data);
    } catch (error) {
      console.error("[cache-handler] set failed; the entry is simply not cached.", error);
    }
  }

  async revalidateTag(...args: unknown[]): Promise<void> {
    const [first] = args;
    const tags = typeof first === "string" ? [first] : Array.isArray(first) ? first : [];
    if (tags.length === 0) {
      return;
    }

    try {
      for (const tag of tags) {
        for (const key of await tagStore.keysForTag(tag)) {
          await blobStore.remove(key);
          const pagePathname = pagePathnameFromCacheKey(key);
          if (pagePathname !== undefined) await blobStore.removeDelivery(deliveryObjectKey(pagePathname));
          await tagStore.forget(key);
        }
      }
    } catch (error) {
      console.error("[cache-handler] revalidateTag failed; TTLs remain the backstop.", error);
    }
  }

  resetRequestCache(): void {
    /* A no-op: the reconciliation sweep owns bulk repair (Phase 5). */
  }
}

/** Exposed for the tests and for callers that need to reason about stored tags (Phase 5). */
export const cacheHandlerInternals = { tagsFromValue };
