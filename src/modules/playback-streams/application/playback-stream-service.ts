import { randomUUID } from "node:crypto";

import { ZodError } from "zod";

import { PlaybackStreamError } from "@/src/modules/playback-streams/domain/playback-stream-errors";
import {
  openStreamSchema,
  STREAM_STALE_AFTER_SECONDS,
} from "@/src/modules/playback-streams/domain/playback-stream-schemas";
import type {
  OpenStreamInput,
  PlaybackStreamActor,
  PlaybackStreamRecord,
} from "@/src/modules/playback-streams/domain/playback-stream-types";
import { getPlaybackStreamRepository } from "@/src/modules/playback-streams/infrastructure/playback-stream-repository";

/** Validates an open/heartbeat payload, converting a schema failure into a 400. */
export function parseOpenStreamInput(input: unknown): OpenStreamInput {
  try {
    return openStreamSchema.parse(input);
  } catch (error) {
    if (error instanceof ZodError) {
      const detail = error.issues[0]?.message || "The playback request failed validation.";
      throw new PlaybackStreamError(detail, "PLAYBACK_STREAM_VALIDATION_FAILED", 400);
    }

    throw error;
  }
}

/** The stale cut-off for `now` — a stream last seen before this instant no longer counts (D5). */
export function staleBefore(now = new Date()): string {
  return new Date(now.getTime() - STREAM_STALE_AFTER_SECONDS * 1000).toISOString();
}

/**
 * Opens a stream row for the acting member. Concurrency is *not* enforced here — the composition
 * gate counts active streams first (§4.5-2) — so this is a plain registry write.
 */
export async function openStream(
  actor: PlaybackStreamActor,
  input: OpenStreamInput,
): Promise<PlaybackStreamRecord> {
  const parsed = parseOpenStreamInput(input);
  const now = new Date().toISOString();
  const record: PlaybackStreamRecord = {
    id: randomUUID(),
    userId: actor.id,
    deviceId: parsed.deviceId,
    episodeId: parsed.episodeId,
    startedAt: now,
    lastHeartbeatAt: now,
  };

  await getPlaybackStreamRepository().createStream(record);

  return record;
}

/**
 * Admits a stream against the member's live cap (§4.5-2, `D5`): the repository counts the member's
 * open, non-stale streams and inserts only under the cap **as one serialized step**, so two
 * simultaneous starts cannot both clear the count and exceed `maxConcurrentStreams`. Returns the
 * admitted record, or `undefined` when the cap is already reached (the caller renders `409`).
 */
export async function admitStream(
  actor: PlaybackStreamActor,
  input: OpenStreamInput,
  maxConcurrentStreams: number,
): Promise<PlaybackStreamRecord | undefined> {
  const parsed = parseOpenStreamInput(input);
  const now = new Date().toISOString();
  const record: PlaybackStreamRecord = {
    id: randomUUID(),
    userId: actor.id,
    deviceId: parsed.deviceId,
    episodeId: parsed.episodeId,
    startedAt: now,
    lastHeartbeatAt: now,
  };

  const admitted = await getPlaybackStreamRepository().admitStream(
    record,
    maxConcurrentStreams,
    staleBefore(),
  );

  return admitted ? record : undefined;
}

/** Refreshes a stream's heartbeat. A stream the member does not own reads back as `undefined`. */
export async function heartbeatStream(
  actor: PlaybackStreamActor,
  streamId: string,
): Promise<PlaybackStreamRecord | undefined> {
  const repository = getPlaybackStreamRepository();
  const record = await repository.getStreamById(streamId);

  if (!record || record.userId !== actor.id || record.endedAt) {
    return undefined;
  }

  const now = new Date().toISOString();
  await repository.touchStream(streamId, now);

  return { ...record, lastHeartbeatAt: now };
}

/**
 * Releases a stream on stop/unload. Returns `false` when it was already closed or absent. Only the
 * member who owns the stream may release it: a stream owned by another member is a
 * `PLAYBACK_STREAM_FORBIDDEN` (403), so a known stream id cannot terminate someone else's playback
 * (`§4.4`). The ownership check mirrors `heartbeatStream`.
 */
export async function releaseStream(actor: PlaybackStreamActor, streamId: string): Promise<boolean> {
  const repository = getPlaybackStreamRepository();
  const record = await repository.getStreamById(streamId);

  if (!record) {
    return false;
  }

  if (record.userId !== actor.id) {
    throw new PlaybackStreamError(
      "You can only stop your own playback streams.",
      "PLAYBACK_STREAM_FORBIDDEN",
      403,
    );
  }

  return repository.endStream(streamId, new Date().toISOString());
}

/** The member's open, non-stale streams, newest first (§4.5-2 dialog). */
export async function listActiveStreams(
  actor: PlaybackStreamActor,
): Promise<PlaybackStreamRecord[]> {
  return getPlaybackStreamRepository().listActiveStreams(actor.id, staleBefore());
}

/** How many non-stale streams the member currently holds. */
export async function countActiveStreams(actor: PlaybackStreamActor): Promise<number> {
  return getPlaybackStreamRepository().countActiveStreams(actor.id, staleBefore());
}

/**
 * Whether the member holds an open, non-stale stream for `episodeId`. The HLS broker requires this
 * before serving a members-only playlist, binding paid delivery to an admitted stream (`§4.5-2`, D5).
 */
export async function hasActiveStreamForEpisode(
  userId: string,
  episodeId: string,
): Promise<boolean> {
  return getPlaybackStreamRepository().hasActiveStreamForEpisode(userId, episodeId, staleBefore());
}
