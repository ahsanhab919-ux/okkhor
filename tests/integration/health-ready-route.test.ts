import { GET } from "@/app/api/health/ready/route";
import {
  resetSchedulerStatusForTesting,
  setSchedulerStatus,
} from "@/app/scheduler/scheduler-status";
import { resetObjectStoreForTesting } from "@/src/modules/media/infrastructure/object-store";

describe("GET /api/health/ready readiness signals", () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.unstubAllGlobals();
    resetObjectStoreForTesting();
    resetSchedulerStatusForTesting();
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

  it("distinguishes the scheduler signal from the database signal", async () => {
    delete process.env.DATABASE_URL;
    setSchedulerStatus({ state: "standby", leader: false, lastTickAt: null });

    const body = await (await GET()).json();

    // The database is memory-mode (no DATABASE_URL) while the scheduler reports its own state.
    expect(body.database).toBe("memory");
    expect(body.scheduler).toEqual({ state: "standby", leader: false, lastTickAt: null });
  });

  it("reports outbox as null when no database is configured", async () => {
    delete process.env.DATABASE_URL;

    const body = await (await GET()).json();

    expect(body.outbox).toBeNull();
    expect(body.redis).toBe("memory");
    expect(body.checkedAt).toEqual(expect.any(String));
  });

  it("reports redis: degraded but stays 200 when Redis is unreachable (fail-open)", async () => {
    delete process.env.DATABASE_URL;
    process.env.EPHEMERAL_STORAGE_DRIVER = "redis";
    delete process.env.REDIS_URL;

    const response = await GET();
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.status).toBe("ready");
    expect(body.redis).toBe("degraded");
  });
});
