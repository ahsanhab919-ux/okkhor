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
});
