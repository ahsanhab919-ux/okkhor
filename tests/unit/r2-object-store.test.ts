import type { R2Config } from "@/src/modules/media/domain/media-config";
import { createR2ObjectStore } from "@/src/modules/media/infrastructure/r2-object-store";

const CONFIG: R2Config = {
  accountId: "acct",
  accessKeyId: "key",
  secretAccessKey: "secret",
  bucket: "media",
};

describe("bounded R2 client", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("retries an idempotent getObject that fails once, then succeeds", async () => {
    const fetchStub = vi
      .fn()
      .mockRejectedValueOnce(new TypeError("network down"))
      .mockResolvedValueOnce(
        new Response(new Uint8Array([1, 2, 3]), {
          status: 200,
          headers: { "content-type": "video/mp2t" },
        }),
      );
    vi.stubGlobal("fetch", fetchStub);

    const body = await createR2ObjectStore(CONFIG).getObject("media/a/0/x.ts");

    expect(fetchStub).toHaveBeenCalledTimes(2);
    expect(body?.bytes.byteLength).toBe(3);
  });

  it("does not retry putObject", async () => {
    const fetchStub = vi.fn().mockRejectedValue(new TypeError("network down"));
    vi.stubGlobal("fetch", fetchStub);

    await expect(
      createR2ObjectStore(CONFIG).putObject("media/a/x.mp4", new Uint8Array([1]), "video/mp4"),
    ).rejects.toMatchObject({ code: "MEDIA_DELIVERY_UNAVAILABLE" });
    expect(fetchStub).toHaveBeenCalledTimes(1);
  });

  it("throws MEDIA_DELIVERY_UNAVAILABLE when every retry fails", async () => {
    const fetchStub = vi.fn().mockRejectedValue(new TypeError("network down"));
    vi.stubGlobal("fetch", fetchStub);

    await expect(createR2ObjectStore(CONFIG).getObject("media/a/0/x.ts")).rejects.toMatchObject({
      code: "MEDIA_DELIVERY_UNAVAILABLE",
      status: 503,
    });
    expect(fetchStub).toHaveBeenCalledTimes(2);
  });
});
