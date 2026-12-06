import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createPostgresLeaderLock } from "@/src/modules/platform/infrastructure/postgres-leader-lock";

type Handler = () => void;

/**
 * A fake `pg.Client`. `nextAcquire` decides what `pg_try_advisory_lock` reports; `fire(event)`
 * simulates the backend dropping the connection.
 */
const { FakeClient } = vi.hoisted(() => {
  class FakeClient {
    static instances: FakeClient[] = [];
    static nextAcquire = true;

    acquire = FakeClient.nextAcquire;
    connected = false;
    ended = false;
    unlockCount = 0;
    private handlers = new Map<string, Handler[]>();

    constructor() {
      FakeClient.instances.push(this);
    }

    async connect(): Promise<void> {
      this.connected = true;
    }

    async end(): Promise<void> {
      this.ended = true;
    }

    async query(sql: string): Promise<{ rows: unknown[] }> {
      if (sql.includes("pg_try_advisory_lock")) {
        return { rows: [{ acquired: this.acquire }] };
      }

      if (sql.includes("pg_advisory_unlock")) {
        this.unlockCount += 1;
      }

      return { rows: [] };
    }

    on(event: string, handler: Handler): this {
      const list = this.handlers.get(event) ?? [];
      list.push(handler);
      this.handlers.set(event, list);

      return this;
    }

    fire(event: string): void {
      for (const handler of this.handlers.get(event) ?? []) {
        handler();
      }
    }
  }

  return { FakeClient };
});

vi.mock("pg", () => ({ Client: FakeClient }));

describe("createPostgresLeaderLock", () => {
  beforeEach(() => {
    FakeClient.instances.length = 0;
    FakeClient.nextAcquire = true;
    // `getPostgresPoolConfig` reads this before the (fake) client is constructed.
    vi.stubEnv("DATABASE_URL", "postgres://localhost:5432/okkhor_test");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("acquires when Postgres grants the lock", async () => {
    const handle = await createPostgresLeaderLock("scheduler").tryAcquire();

    expect(handle).not.toBeNull();
    expect(FakeClient.instances[0].connected).toBe(true);
  });

  it("returns null when another session already holds the lock", async () => {
    FakeClient.nextAcquire = false;

    const handle = await createPostgresLeaderLock("scheduler").tryAcquire();

    expect(handle).toBeNull();
    // The loser closes its dedicated connection so it does not leak.
    expect(FakeClient.instances[0].ended).toBe(true);
  });

  it("releases the lock and closes the connection, idempotently", async () => {
    const handle = await createPostgresLeaderLock("scheduler").tryAcquire();
    const client = FakeClient.instances[0];

    await handle?.release();
    await handle?.release();

    expect(client.unlockCount).toBe(1);
    expect(client.ended).toBe(true);
  });

  it("steps down when the held connection drops, without a redundant unlock", async () => {
    const handle = await createPostgresLeaderLock("scheduler").tryAcquire();
    const client = FakeClient.instances[0];
    const onLost = vi.fn();

    handle?.onLost(onLost);
    client.fire("error");

    expect(onLost).toHaveBeenCalledTimes(1);

    await handle?.release();

    // The connection is already gone, so no unlock is attempted against a dead backend.
    expect(client.unlockCount).toBe(0);
  });

  it("propagates a connect failure and closes the client", async () => {
    const originalConnect = FakeClient.prototype.connect;
    FakeClient.prototype.connect = async () => {
      throw new Error("no route to host");
    };

    try {
      await expect(createPostgresLeaderLock("scheduler").tryAcquire()).rejects.toThrow(
        "no route to host",
      );
      expect(FakeClient.instances[0].ended).toBe(true);
    } finally {
      FakeClient.prototype.connect = originalConnect;
    }
  });
});
