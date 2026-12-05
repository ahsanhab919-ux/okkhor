import { GET } from "@/app/api/health/ready/route";
import { resetObjectStoreForTesting } from "@/src/modules/media/infrastructure/object-store";

describe("GET /api/health/ready delivery sub-signal", () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.unstubAllGlobals();
    resetObjectStoreForTesting();
  });

  it("reports delivery: ok with a memory driver", async () => {
    delete process.env.DATABASE_URL;
    delete process.env.MEDIA_OBJECT_DRIVER;

    const body = await (await GET()).json();

    expect(body.status).toBe("ready");
    expect(body.delivery).toBe("ok");
  });

  it("reports delivery: degraded but stays 200 when the R2 probe fails", async () => {
    delete process.env.DATABASE_URL;
    process.env.MEDIA_OBJECT_DRIVER = "r2";
    process.env.R2_ACCOUNT_ID = "acct";
    process.env.R2_ACCESS_KEY_ID = "key";
    process.env.R2_SECRET_ACCESS_KEY = "secret";
    process.env.R2_BUCKET = "media";
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("network down")));

    const response = await GET();
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.delivery).toBe("degraded");
  });
});
