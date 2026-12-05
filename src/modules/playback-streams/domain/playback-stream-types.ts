import type { UserRole } from "@/src/modules/identity/domain/auth-types";

/** One open/closed playback session — the concurrency ledger for a member (§4.2, D5). */
export type PlaybackStreamRecord = {
  id: string;
  userId: string;
  deviceId?: string;
  episodeId?: string;
  startedAt: string;
  lastHeartbeatAt: string;
  endedAt?: string;
};

export type PlaybackStreamActor = {
  id: string;
  roles: UserRole[];
};

export type OpenStreamInput = {
  episodeId: string;
  deviceId?: string;
  /** Present on a heartbeat: refresh this stream instead of opening a new one. */
  streamId?: string;
};

export type PlaybackStreamRepository = {
  createStream(record: PlaybackStreamRecord): Promise<void>;
  getStreamById(id: string): Promise<PlaybackStreamRecord | undefined>;
  touchStream(id: string, at: string): Promise<void>;
  /** Closes an open stream; returns `false` when it was already closed or absent. */
  endStream(id: string, at: string): Promise<boolean>;
  /** Open, non-stale streams for a member, newest first. `staleBefore` is `now − 120s` (D5). */
  listActiveStreams(userId: string, staleBefore: string): Promise<PlaybackStreamRecord[]>;
  countActiveStreams(userId: string, staleBefore: string): Promise<number>;
};

export type PlaybackStreamStore = {
  streams: Map<string, PlaybackStreamRecord>;
};
