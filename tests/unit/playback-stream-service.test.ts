import {
  admitStream,
  countActiveStreams,
  heartbeatStream,
  listActiveStreams,
  openStream,
  releaseStream,
  staleBefore,
} from "@/src/modules/playback-streams/application/playback-stream-service";
import type { PlaybackStreamActor } from "@/src/modules/playback-streams/domain/playback-stream-types";
import { getPlaybackStreamRepository } from "@/src/modules/playback-streams/infrastructure/playback-stream-repository";
import { resetPlaybackStreamStoreForTesting } from "@/src/modules/playback-streams/infrastructure/playback-stream-store";

const ACTOR: PlaybackStreamActor = { id: "user-1", roles: ["learner"] };
const OTHER: PlaybackStreamActor = { id: "user-2", roles: ["learner"] };

beforeEach(() => {
  resetPlaybackStreamStoreForTesting();
});

describe("playback stream service", () => {
  it("opens a stream with a fresh heartbeat and counts it as active", async () => {
    const record = await openStream(ACTOR, { episodeId: "ep-1", deviceId: "dev-1" });

    expect(record.userId).toBe("user-1");
    expect(record.endedAt).toBeUndefined();
    expect(await countActiveStreams(ACTOR)).toBe(1);
    expect((await listActiveStreams(ACTOR)).map((s) => s.id)).toEqual([record.id]);
  });

  it("releases a stream exactly once", async () => {
    const record = await openStream(ACTOR, { episodeId: "ep-1" });

    expect(await releaseStream(ACTOR, record.id)).toBe(true);
    expect(await releaseStream(ACTOR, record.id)).toBe(false);
    expect(await countActiveStreams(ACTOR)).toBe(0);
  });

  it("returns false when releasing an unknown or already-closed stream", async () => {
    expect(await releaseStream(ACTOR, "missing")).toBe(false);

    const record = await openStream(ACTOR, { episodeId: "ep-1" });

    await releaseStream(ACTOR, record.id);

    expect(await releaseStream(ACTOR, record.id)).toBe(false);
  });

  it("refuses to release another member's stream and leaves it open", async () => {
    const record = await openStream(ACTOR, { episodeId: "ep-1" });

    await expect(releaseStream(OTHER, record.id)).rejects.toMatchObject({
      code: "PLAYBACK_STREAM_FORBIDDEN",
      status: 403,
    });

    // The intruder's rejected release did not close the owner's stream.
    expect(await countActiveStreams(ACTOR)).toBe(1);
    expect(await releaseStream(ACTOR, record.id)).toBe(true);
  });

  it("refreshes the heartbeat of the member's own open stream only", async () => {
    const record = await openStream(ACTOR, { episodeId: "ep-1" });

    expect((await heartbeatStream(OTHER, record.id))).toBeUndefined();
    const touched = await heartbeatStream(ACTOR, record.id);
    expect(touched?.id).toBe(record.id);
  });

  it("ignores a stream whose heartbeat is older than the stale window (D5)", async () => {
    const repository = getPlaybackStreamRepository();
    await repository.createStream({
      id: "stale-1",
      userId: "user-1",
      episodeId: "ep-1",
      startedAt: "2026-12-05T00:00:00.000Z",
      lastHeartbeatAt: "2026-12-05T00:00:00.000Z",
    });

    expect(await countActiveStreams(ACTOR)).toBe(0);
    expect(await repository.countActiveStreams("user-1", "2026-12-04T23:00:00.000Z")).toBe(1);
    expect(staleBefore(new Date("2026-12-05T00:02:00.000Z"))).toBe("2026-12-05T00:00:00.000Z");
  });

  it("admits up to the cap and refuses the stream past it (D5)", async () => {
    expect((await admitStream(ACTOR, { episodeId: "ep-1" }, 1))?.userId).toBe("user-1");
    expect(await countActiveStreams(ACTOR)).toBe(1);

    // The second start is refused and writes nothing, so the member never exceeds the cap.
    expect(await admitStream(ACTOR, { episodeId: "ep-2" }, 1)).toBeUndefined();
    expect(await countActiveStreams(ACTOR)).toBe(1);
  });

  it("serializes simultaneous admissions so two starts cannot both clear the cap", async () => {
    const results = await Promise.all([
      admitStream(ACTOR, { episodeId: "ep-1" }, 1),
      admitStream(ACTOR, { episodeId: "ep-2" }, 1),
    ]);

    expect(results.filter(Boolean)).toHaveLength(1);
    expect(await countActiveStreams(ACTOR)).toBe(1);
  });
});
