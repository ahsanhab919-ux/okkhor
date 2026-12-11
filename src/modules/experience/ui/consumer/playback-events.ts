/**
 * The player's measurement client (`§4.8`). Player events are sent with `navigator.sendBeacon` so
 * they still leave the page during a navigation or a tab close; `fetch(..., { keepalive: true })`
 * is the fallback where the Beacon API is unavailable. Nothing here is authoritative — the server
 * resolves the acting member from the cookie (`POST /api/analytics/events`) — so a dropped event is
 * swallowed and never allowed to interrupt playback.
 */
export const PLAYBACK_EVENT_NAMES = [
  "sample_start",
  "playback_start",
  "playback_start_failure",
  "rebuffer",
  "resume_success",
  "playback_recovery",
  "brand_intro_shown",
  "brand_endcard_shown",
  "brand_endcard_auto_advance",
  "qoe_summary",
] as const;

export type PlaybackEventName = (typeof PLAYBACK_EVENT_NAMES)[number];

const ENDPOINT = "/api/analytics/events";

/** Groups a viewer's events across one playthrough (one player mount). */
export function createPlaybackSessionId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }

  return `sess-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export type PlaybackEventInput = {
  name: PlaybackEventName;
  sessionId: string;
  episodeId?: string;
  properties?: Record<string, unknown>;
};

/** Fire-and-forget: a failed send is swallowed, because telemetry must never disturb playback. */
export function emitPlaybackEvent(input: PlaybackEventInput): void {
  if (typeof window === "undefined") {
    return;
  }

  const payload = JSON.stringify({
    name: input.name,
    sessionId: input.sessionId,
    ...(input.episodeId ? { episodeId: input.episodeId } : {}),
    ...(input.properties ? { properties: input.properties } : {}),
  });

  if (typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
    const sent = navigator.sendBeacon(ENDPOINT, new Blob([payload], { type: "application/json" }));

    if (sent) {
      return;
    }
  }

  void fetch(ENDPOINT, {
    method: "POST",
    credentials: "include",
    headers: { "content-type": "application/json" },
    keepalive: true,
    body: payload,
  }).catch(() => undefined);
}
