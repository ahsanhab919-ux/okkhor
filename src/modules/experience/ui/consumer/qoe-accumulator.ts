/**
 * The client-side QoE counters (TQ design §6.2). Pure and framework-free: the player feeds it the
 * hls.js/`<video>` events and reads one `snapshot()` at flush time. Nothing here is authoritative —
 * the route resolves the member and stamps the expected lane — so it only measures the served lane's
 * own view of the session.
 */

/** The largest forward gap between two timeupdates that counts as watched time (a seek is larger). */
const MAX_TICK_SECONDS = 5;

/** The §6.2 counters plus the lane the player mounted. */
export type QoeSnapshot = {
  lane: "hls" | "stream";
  startupMs: number;
  playedSeconds: number;
  deliveredBytes: number;
  rebufferCount: number;
  rebufferSeconds: number;
  renditionHeight: number;
  renditionSwitches: number;
  failures: number;
  completed: boolean;
};

export type QoeAccumulator = {
  /** The play intent (a `play`), used to measure startup latency; idempotent. */
  intent(nowMs: number): void;
  /** The first `playing`, or the end of a rebuffer; starts the startup clock once. */
  playing(nowMs: number): void;
  /** A `pause`; later timeupdates no longer count as watched time. */
  paused(): void;
  /** A `waiting`; opens a rebuffer window if none is open. */
  waiting(nowMs: number): void;
  /** A `timeupdate`'s `currentTime`, in seconds. */
  timeUpdate(position: number): void;
  /** Bytes delivered by one fragment (`FRAG_LOADED`). */
  bytes(delivered: number): void;
  /** The rendition height now playing (`LEVEL_SWITCHED`); a change counts as a switch. */
  rendition(height: number): void;
  /** A fatal error or a `<video>` error. */
  failure(): void;
  /** Playback reached the end (`ended`). */
  ended(): void;
  /** The final §6.2 measurement for the given lane. */
  snapshot(lane: QoeSnapshot["lane"]): QoeSnapshot;
};

export function createQoeAccumulator(): QoeAccumulator {
  let intentAtMs: number | null = null;
  let startedAtMs: number | null = null;
  let lastPosition = 0;
  let playing = false;
  let playedSeconds = 0;
  let deliveredBytes = 0;
  let rebufferCount = 0;
  let rebufferStartedAtMs: number | null = null;
  let rebufferSeconds = 0;
  let renditionHeight = 0;
  let renditionSwitches = 0;
  let failures = 0;
  let completed = false;

  return {
    intent(nowMs) {
      if (intentAtMs === null) {
        intentAtMs = nowMs;
      }
    },
    playing(nowMs) {
      if (startedAtMs === null) {
        startedAtMs = nowMs;
      }

      playing = true;

      if (rebufferStartedAtMs !== null) {
        rebufferSeconds += Math.max(0, (nowMs - rebufferStartedAtMs) / 1000);
        rebufferStartedAtMs = null;
      }
    },
    paused() {
      playing = false;
    },
    waiting(nowMs) {
      if (rebufferStartedAtMs === null) {
        rebufferStartedAtMs = nowMs;
        rebufferCount += 1;
      }
    },
    timeUpdate(position) {
      const delta = position - lastPosition;
      lastPosition = position;

      if (playing && delta > 0 && delta <= MAX_TICK_SECONDS) {
        playedSeconds += delta;
      }
    },
    bytes(delivered) {
      if (delivered > 0) {
        deliveredBytes += delivered;
      }
    },
    rendition(height) {
      if (height <= 0) {
        return;
      }

      if (renditionHeight > 0 && height !== renditionHeight) {
        renditionSwitches += 1;
      }

      renditionHeight = height;
    },
    failure() {
      failures += 1;
    },
    ended() {
      completed = true;
    },
    snapshot(lane) {
      return {
        lane,
        startupMs:
          intentAtMs !== null && startedAtMs !== null ? Math.max(0, startedAtMs - intentAtMs) : 0,
        playedSeconds,
        deliveredBytes,
        rebufferCount,
        rebufferSeconds,
        renditionHeight,
        renditionSwitches,
        failures,
        completed,
      };
    },
  };
}
