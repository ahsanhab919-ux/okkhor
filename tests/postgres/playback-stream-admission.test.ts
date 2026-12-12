import { randomUUID } from "node:crypto";

import { afterAll, describe, expect, it } from "vitest";

import { getPostgresAuthRepository } from "@/src/modules/identity/infrastructure/postgres-auth-repository";
import type { PlaybackStreamRecord } from "@/src/modules/playback-streams/domain/playback-stream-types";
import { getPostgresPlaybackStreamRepository } from "@/src/modules/playback-streams/infrastructure/postgres-playback-stream-repository";
import {
  closeSharedPostgresPool,
  getSharedPostgresPool,
} from "@/src/modules/platform/infrastructure/postgres-config";

const HAS_POSTGRES = Boolean(process.env.DATABASE_URL);

/** `now − 120s` — the D5 stale cut-off, so freshly-seeded rows always count as active. */
function staleBefore(): string {
  return new Date(Date.now() - 120_000).toISOString();
}

describe.skipIf(!HAS_POSTGRES)("atomic playback stream admission", () => {
  const createdUserIds: string[] = [];

  afterAll(async () => {
    if (!HAS_POSTGRES) {
      return;
    }

    const pool = getSharedPostgresPool();
    await pool.query("DELETE FROM playback_streams WHERE user_id = ANY($1)", [createdUserIds]);
    await pool.query("DELETE FROM auth_users WHERE id = ANY($1)", [createdUserIds]);
    await closeSharedPostgresPool();
  });

  async function seedMember(): Promise<string> {
    const userId = randomUUID();
    const now = new Date().toISOString();

    createdUserIds.push(userId);

    await getPostgresAuthRepository().createUser({
      id: userId,
      email: `stream-${randomUUID()}@example.com`,
      displayName: "Streaming Member",
      locale: "bn-BD",
      roles: ["learner"],
      accountKind: "member",
      createdAt: now,
      updatedAt: now,
      passwordUpdatedAt: now,
      passwordHash: "hash",
    });

    return userId;
  }

  function stream(userId: string): PlaybackStreamRecord {
    const now = new Date().toISOString();

    return { id: randomUUID(), userId, startedAt: now, lastHeartbeatAt: now };
  }

  it("admits only one of two simultaneous starts at a cap of one", async () => {
    const repo = getPostgresPlaybackStreamRepository();
    const userId = await seedMember();
    const cutoff = staleBefore();

    // Two independent transactions race to admit; the per-member advisory lock serializes them, so
    // exactly one clears the count-and-insert check and the cap is never exceeded (D5).
    const results = await Promise.all([
      repo.admitStream(stream(userId), 1, cutoff),
      repo.admitStream(stream(userId), 1, cutoff),
    ]);

    expect(results.filter(Boolean)).toHaveLength(1);
    expect(await repo.countActiveStreams(userId, cutoff)).toBe(1);
  });

  it("admits both starts while under the cap and refuses the one past it", async () => {
    const repo = getPostgresPlaybackStreamRepository();
    const userId = await seedMember();
    const cutoff = staleBefore();

    expect(await repo.admitStream(stream(userId), 2, cutoff)).toBe(true);
    expect(await repo.admitStream(stream(userId), 2, cutoff)).toBe(true);
    expect(await repo.admitStream(stream(userId), 2, cutoff)).toBe(false);
    expect(await repo.countActiveStreams(userId, cutoff)).toBe(2);
  });

  it("does not count a stale stream against the cap (D5)", async () => {
    const repo = getPostgresPlaybackStreamRepository();
    const userId = await seedMember();
    const cutoff = staleBefore();
    const longAgo = new Date(Date.now() - 3_600_000).toISOString();

    await repo.createStream({
      id: randomUUID(),
      userId,
      startedAt: longAgo,
      lastHeartbeatAt: longAgo,
    });

    expect(await repo.admitStream(stream(userId), 1, cutoff)).toBe(true);
    expect(await repo.countActiveStreams(userId, cutoff)).toBe(1);
  });
});
