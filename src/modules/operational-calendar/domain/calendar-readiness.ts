import { PREPARATION_ACTIONS, READINESS_CHECKLIST, type PreparationActionDefinition, type ReadinessChecklist } from "@/src/modules/operational-calendar/domain/calendar-checklist";
import {
  CONFIDENCE_ORDER,
  IMPACT_LEAD_TIME_HOURS,
  MIN_CONFIDENCE_FOR_REVIEW,
  MIN_LEAD_TIME_HOURS,
} from "@/src/modules/operational-calendar/domain/calendar-config";
import type { CalendarEvent, CalendarImpact } from "@/src/modules/operational-calendar/domain/calendar-types";

const MILLISECONDS_PER_HOUR = 60 * 60 * 1000;

/**
 * Where an event sits relative to its readiness lead window and its demand window
 * (`operational-calendar.md` §4):
 *
 * - `expired` — an ad hoc entry past its `expiresAt`; no longer trusted.
 * - `in_window` — the current time is inside `[windowStart, windowEnd]`.
 * - `closed` — the window has passed.
 * - `watching` — recorded, but below the confidence threshold, so no review opens.
 * - `open` — inside the readiness lead window; readiness work begins.
 * - `scheduled` — before the readiness lead window.
 */
export type CalendarReadinessState = "watching" | "scheduled" | "open" | "in_window" | "closed" | "expired";

/** A resolved readiness position for one event (`operational-calendar.md` §4). */
export type CalendarReadiness = {
  state: CalendarReadinessState;
  /** `windowStart - leadTimeHours`, as an ISO-8601 instant. */
  readinessStart: string;
  /** The lead time applied, in hours; never below the 24-hour floor. */
  leadTimeHours: number;
  /** Hours from `now` until `windowStart`; negative once the window has started. */
  hoursUntilWindow: number;
};

/** One row of the readiness view: the event, its readiness, and the §5/§6 content beside it. */
export type CalendarReadinessViewEntry = {
  event: CalendarEvent;
  readiness: CalendarReadiness;
  checklist: ReadinessChecklist;
  actions: PreparationActionDefinition[];
};

/**
 * Whether a string is a timezone the runtime recognizes (an IANA zone), by letting
 * `Intl.DateTimeFormat` validate it. A `RangeError` means the zone is not recognized
 * (`operational-calendar.md` §3.1).
 */
export function isIanaTimeZone(value: string): boolean {
  if (value.trim().length === 0) {
    return false;
  }

  try {
    new Intl.DateTimeFormat(undefined, { timeZone: value });

    return true;
  } catch (error) {
    if (error instanceof RangeError) {
      return false;
    }

    throw error;
  }
}

/**
 * The readiness lead time for an expected impact, floored at the handbook's 24-Hour Readiness Rule
 * (`operational-calendar.md` §4, `ENGINEERING_HANDBOOK.md` §13.2): readiness may begin earlier for a
 * higher impact, but never less than 24 hours before the window.
 */
export function resolveLeadTimeHours(expectedImpact: CalendarImpact): number {
  const configured = IMPACT_LEAD_TIME_HOURS[expectedImpact];
  return Math.max(MIN_LEAD_TIME_HOURS, Number.isFinite(configured) ? configured : MIN_LEAD_TIME_HOURS);
}

/** `windowStart - leadTimeHours`, as an ISO-8601 instant (`operational-calendar.md` §4). */
export function resolveReadinessStart(event: CalendarEvent): string {
  const windowStartMs = Date.parse(event.windowStart);
  const leadTimeMs = resolveLeadTimeHours(event.expectedImpact) * MILLISECONDS_PER_HOUR;

  if (!Number.isFinite(windowStartMs)) {
    return new Date(0).toISOString();
  }

  return new Date(windowStartMs - leadTimeMs).toISOString();
}

/** Whether an event's confidence is below the threshold that opens a readiness review (§4). */
function isBelowReviewThreshold(confidence: CalendarEvent["confidence"]): boolean {
  return CONFIDENCE_ORDER.indexOf(confidence) < CONFIDENCE_ORDER.indexOf(MIN_CONFIDENCE_FOR_REVIEW);
}

/**
 * Resolves an event's readiness state at a given instant, applying the §4 precedence: an expired
 * ad hoc entry first, then the in-window and closed states, then confidence (a below-threshold event
 * is only watched), then whether the readiness lead window has opened.
 */
export function resolveReadiness(event: CalendarEvent, now: Date): CalendarReadiness {
  const leadTimeHours = resolveLeadTimeHours(event.expectedImpact);
  const readinessStart = resolveReadinessStart(event);
  const nowMs = now.getTime();
  const windowStartMs = Date.parse(event.windowStart);
  const windowEndMs = Date.parse(event.windowEnd);
  const readinessStartMs = Date.parse(readinessStart);
  const hoursUntilWindow = (windowStartMs - nowMs) / MILLISECONDS_PER_HOUR;

  let state: CalendarReadinessState;

  if (event.recurrence === "none" && event.expiresAt !== undefined && nowMs > Date.parse(event.expiresAt)) {
    state = "expired";
  } else if (nowMs >= windowStartMs && nowMs <= windowEndMs) {
    state = "in_window";
  } else if (nowMs > windowEndMs) {
    state = "closed";
  } else if (isBelowReviewThreshold(event.confidence)) {
    state = "watching";
  } else if (nowMs >= readinessStartMs) {
    state = "open";
  } else {
    state = "scheduled";
  }

  return { state, readinessStart, leadTimeHours, hoursUntilWindow };
}

/** The sort rank for a state: events needing attention (`open`, `in_window`) come first (§4). */
function readinessRank(state: CalendarReadinessState): number {
  return state === "open" || state === "in_window" ? 0 : 1;
}

/**
 * Builds the readiness view: every event with its readiness, the fixed §5 checklist, and the §6
 * actions, ordered so the events that need attention (`open`, `in_window`) come first and the rest
 * follow by `windowStart` ascending (`operational-calendar.md` §4, §5, §6).
 */
export function buildReadinessView(
  events: readonly CalendarEvent[],
  now: Date,
): CalendarReadinessViewEntry[] {
  return events
    .map((event) => ({
      event,
      readiness: resolveReadiness(event, now),
      checklist: READINESS_CHECKLIST,
      actions: Object.values(PREPARATION_ACTIONS),
    }))
    .sort(
      (left, right) =>
        readinessRank(left.readiness.state) - readinessRank(right.readiness.state) ||
        Date.parse(left.event.windowStart) - Date.parse(right.event.windowStart),
    );
}
