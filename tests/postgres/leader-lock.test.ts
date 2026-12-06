import { afterAll, describe, expect, it } from "vitest";

import { createPostgresLeaderLock } from "@/src/modules/platform/infrastructure/postgres-leader-lock";
import { closeSharedPostgresPool } from "@/src/modules/platform/infrastructure/postgres-config";

const HAS_POSTGRES = Boolean(process.env.DATABASE_URL);

describe.skipIf(!HAS_POSTGRES)("postgres leader lock", () => {
  afterAll(async () => {
    await closeSharedPostgresPool();
  });

  it("elects one holder across two sessions and lets the next take over after release", async () => {
    const name = `pgtest-lock-${Date.now()}`;
    const first = createPostgresLeaderLock(name);
    const second = createPostgresLeaderLock(name);

    const heldFirst = await first.tryAcquire();
    expect(heldFirst).not.toBeNull();

    // A second session cannot hold the same lock while the first is live.
    expect(await second.tryAcquire()).toBeNull();

    await heldFirst?.release();

    // With the first released, the lock is free again.
    const heldSecond = await second.tryAcquire();
    expect(heldSecond).not.toBeNull();

    await heldSecond?.release();
  });
});
