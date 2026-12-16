/**
 * The launch analytics taxonomy (`§4.8`). Every emitted event name must be one of these; the tuple
 * is the single source for schema validation, the record route, and the dashboard rollups.
 */
export const ANALYTICS_EVENT_NAMES = [
  "sample_start",
  "playback_start",
  "playback_start_failure",
  "rebuffer",
  "checkout_start",
  "checkout_success",
  "first_paid_playback",
  "resume_success",
  "returning_watcher",
  "playback_recovery",
  "brand_intro_shown",
  "brand_endcard_shown",
  "brand_endcard_auto_advance",
  "qoe_summary",
] as const;

export type AnalyticsEventName = (typeof ANALYTICS_EVENT_NAMES)[number];

/**
 * Events only the server may record: the commerce-funnel tail (`checkout_start`, `checkout_success`,
 * `first_paid_playback`) and the return-visit signal `returning_watcher`. The browser player never
 * emits these — its set is `PLAYBACK_EVENT_NAMES` in the experience module — so a browser submission
 * of one is a forged conversion signal. The ingestion route rejects them (`M12`); they are written
 * only by the server-side emitters that call `recordEvent` directly.
 */
export const SERVER_OWNED_ANALYTICS_EVENTS = [
  "checkout_start",
  "checkout_success",
  "first_paid_playback",
  "returning_watcher",
] as const satisfies readonly AnalyticsEventName[];

/** Whether `name` is one the browser must not author (see `SERVER_OWNED_ANALYTICS_EVENTS`). */
export function isServerOwnedAnalyticsEvent(name: string): boolean {
  return (SERVER_OWNED_ANALYTICS_EVENTS as readonly string[]).includes(name);
}

/**
 * A single measurement event. `sessionId` groups a viewer's events across a playthrough; `userId`
 * and `episodeId` are present only when the event is attributable to a signed-in member or a
 * specific episode.
 */
export type AnalyticsEvent = {
  id: string;
  name: AnalyticsEventName;
  userId: string | null;
  episodeId: string | null;
  sessionId: string;
  /** Free-form, already-validated event payload; kept opaque to the module. */
  properties: Record<string, unknown>;
  /** ISO-8601 instant the event occurred. */
  occurredAt: string;
};

/** The input to `recordEvent`; the id, `userId`, and `occurredAt` are filled in by the service. */
export type RecordEventInput = {
  name: AnalyticsEventName;
  sessionId: string;
  userId?: string | null;
  episodeId?: string | null;
  properties?: Record<string, unknown>;
  occurredAt?: string;
};

/** A half-open reporting window `[since, until)`, both ISO-8601 instants. */
export type AnalyticsWindow = {
  since: string;
  until: string;
  /**
   * Narrows the window to these episodes. Absent — every event in the window, the platform-wide
   * rollup the admin console reads. Present — only events attributed to one of these episodes, the
   * creator-scoped rollup a scholar sees for the titles they published; an empty array matches
   * nothing and events with no `episodeId` never match a scoped window.
   */
  episodeIds?: string[];
};

/** A per-name tally inside a window. */
export type AnalyticsEventCount = {
  name: AnalyticsEventName;
  count: number;
};

/** The persistence port for measurement events, implemented by the memory and postgres drivers. */
export type AnalyticsRepository = {
  /** Appends an event. Measurement is append-only; nothing is ever updated or deleted. */
  recordEvent(event: AnalyticsEvent): Promise<AnalyticsEvent>;
  /** Per-name tallies within the window, ordered `count` descending then `name` ascending. */
  countEventsByName(window: AnalyticsWindow): Promise<AnalyticsEventCount[]>;
  /** The number of distinct `sessionId`s with at least one event inside the window. */
  countDistinctSessions(window: AnalyticsWindow): Promise<number>;
};

export type AnalyticsStore = {
  events: Map<string, AnalyticsEvent>;
};
