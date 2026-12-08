import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { createMemoryObjectStore } from "@/src/modules/media/infrastructure/memory-object-store";

describe("memory object store", () => {
  it("round-trips bytes and content type", async () => {
    const store = createMemoryObjectStore();
    const bytes = new TextEncoder().encode("#EXTM3U\n");

    await store.putObject("media/ep-1/hls/master.m3u8", bytes, "application/vnd.apple.mpegurl");

    const fetched = await store.getObject("media/ep-1/hls/master.m3u8");

    expect(fetched?.contentType).toBe("application/vnd.apple.mpegurl");
    expect(Array.from(fetched?.bytes ?? [])).toEqual(Array.from(bytes));
  });

  it("reports the byte length through head", async () => {
    const store = createMemoryObjectStore();
    const bytes = new Uint8Array([1, 2, 3, 4, 5]);

    await store.putObject("a.bin", bytes, "application/octet-stream");

    await expect(store.head("a.bin")).resolves.toEqual({ sizeBytes: 5 });
  });

  it("returns undefined for a missing object and after removal", async () => {
    const store = createMemoryObjectStore();

    await expect(store.getObject("missing.bin")).resolves.toBeUndefined();

    await store.putObject("gone.bin", new Uint8Array([9]), "text/plain");
    await store.remove("gone.bin");

    await expect(store.getObject("gone.bin")).resolves.toBeUndefined();
  });

  it("streams an object to a file path, reporting a miss for a missing key", async () => {
    const store = createMemoryObjectStore();
    const dir = await mkdtemp(join(tmpdir(), "okkhor-objstore-"));

    try {
      await store.putObject(
        "media/ep-1/hls/master.m3u8",
        new TextEncoder().encode("#EXTM3U\n"),
        "application/vnd.apple.mpegurl",
      );

      const dest = join(dir, "master.m3u8");

      await expect(store.downloadToFile("media/ep-1/hls/master.m3u8", dest)).resolves.toBe(true);
      expect(await readFile(dest, "utf8")).toBe("#EXTM3U\n");

      await expect(store.downloadToFile("missing.bin", join(dir, "missing.bin"))).resolves.toBe(false);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("removes every object under a prefix, leaving its siblings", async () => {
    const store = createMemoryObjectStore();

    await store.putObject("media/a/hls/master.m3u8", new Uint8Array([1]), "application/vnd.apple.mpegurl");
    await store.putObject("media/a/hls/0/segment_000.ts", new Uint8Array([2]), "video/mp2t");
    await store.putObject("media/a/source.mp4", new Uint8Array([3]), "video/mp4");

    await store.removePrefix("media/a/hls");

    expect(store.has("media/a/hls/master.m3u8")).toBe(false);
    expect(store.has("media/a/hls/0/segment_000.ts")).toBe(false);
    expect(store.has("media/a/source.mp4")).toBe(true);
  });
});
