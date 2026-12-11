/**
 * The QoE lane vocabulary (TQ design §6.2). A lane is the delivery path a player mounted: the R2
 * self-hosted lane (`hls`) or the Cloudflare Stream lane (`stream`). The deprecated direct-URL
 * `file` lane is deliberately absent — it is not instrumented (§3).
 */
export const QOE_LANES = ["hls", "stream"] as const;

export type QoeLane = (typeof QOE_LANES)[number];

/**
 * Maps a stored `Episode.videoProvider` to the lane it should be served on (§6.2, §6.7). Anything
 * else — a plain `url`, or no provider — has no lane and is not measured.
 */
export function providerToLane(provider: string | null | undefined): QoeLane | null {
  if (provider === "hls") {
    return "hls";
  }

  if (provider === "stream") {
    return "stream";
  }

  return null;
}

/**
 * One playback session's QoE measurement (§6.2, §6.6). The client reports the numeric counters; the
 * route stamps `expectedLane` (from the episode's provider) and derives `laneMismatch`, and the
 * service resolves `userId` from the cookie — never from the client. `id` is the deterministic
 * session id, so a replayed K2 record is deduped (§6.5).
 */
export type QoeSessionRecord = {
  /** Deterministic id (the client `sessionId`); the `qoe_sessions` primary key (§6.5). */
  id: string;
  /** Groups the session; equals `id` today, kept explicit for a future client sequence. */
  sessionId: string;
  /** The acting member resolved from the cookie, or `null` for an anonymous viewer. */
  userId: string | null;
  episodeId: string | null;
  /** The lane the player reported it mounted. */
  lane: QoeLane;
  /** The lane the episode's provider implies, stamped server-side; `null` when the episode is unknown. */
  expectedLane: QoeLane | null;
  /** `true` when the played lane differs from the expected lane (§6.2, D7). */
  laneMismatch: boolean;
  startupMs: number;
  playedSeconds: number;
  deliveredBytes: number;
  rebufferCount: number;
  rebufferSeconds: number;
  renditionHeight: number;
  renditionSwitches: number;
  failures: number;
  completed: boolean;
  occurredAt: string;
};

/** A single `(bucket_start, lane, episode_id)` aggregate (§6.6). `episodeId: null` is the platform rollup. */
export type QoeRollupBucket = {
  bucketStart: string;
  lane: QoeLane;
  episodeId: string | null;
  sessions: number;
  deliveredSeconds: number;
  deliveredBytes: number;
  rebufferCount: number;
  rebufferSeconds: number;
  failures: number;
  completions: number;
  mismatches: number;
};
