import type { CalendarConfidence, CalendarImpact } from "@/src/modules/operational-calendar/domain/calendar-types";

export type OperationalCalendarStorageDriver = "auto" | "memory" | "postgres";

/**
 * The default IANA timezone for the primary region (`operational-calendar.md` §3.1). It is a
 * default, not an assumption — every window records its own `timezone`.
 */
export const DEFAULT_CALENDAR_TIMEZONE = "Asia/Dhaka";

/**
 * The handbook's 24-Hour Readiness Rule floor (`operational-calendar.md` §4, `ENGINEERING_HANDBOOK.md`
 * §13.2): readiness checks begin **at least** 24 hours before `windowStart`, never less.
 */
export const MIN_LEAD_TIME_HOURS = 24;

/**
 * The readiness lead time per expected impact (`operational-calendar.md` §4): a higher expected
 * impact begins readiness earlier, never later than the 24-hour floor.
 */
export const IMPACT_LEAD_TIME_HOURS: Record<CalendarImpact, number> = {
  low: 24,
  medium: 48,
  high: 72,
};

/**
 * The confidence threshold at which an event opens a readiness review (`operational-calendar.md`
 * §4). Below it an event is recorded and watched, but no review opens.
 */
export const MIN_CONFIDENCE_FOR_REVIEW: CalendarConfidence = "medium";

/** The confidence ordering, lowest first, so the review threshold can be compared by rank (§4). */
export const CONFIDENCE_ORDER: readonly CalendarConfidence[] = ["low", "medium", "high"];

/** The operational-calendar/storage layer selection (`auto | memory | postgres`), read once in `infrastructure`. */
export function resolveOperationalCalendarStorageDriver(): OperationalCalendarStorageDriver {
  const driver = process.env.OPERATIONAL_CALENDAR_STORAGE_DRIVER;

  if (driver === "memory" || driver === "postgres") {
    return driver;
  }

  return "auto";
}
