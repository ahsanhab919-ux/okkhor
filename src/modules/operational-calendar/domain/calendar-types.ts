import type { AccessClaims, UserRole } from "@/src/modules/identity/domain/auth-types";

/**
 * How a calendar event repeats (`operational-calendar.md` §3). A known regional demand event is
 * usually `annual` (Eid, exam season) or `weekly`; an ad hoc suspected spike is `none`, and must
 * then carry an `expiresAt` (§3.1).
 */
export const CALENDAR_RECURRENCES = ["none", "annual", "monthly", "weekly", "custom"] as const;

export type CalendarRecurrence = (typeof CALENDAR_RECURRENCES)[number];

/**
 * How much an event's date and impact are trusted (`operational-calendar.md` §3.1). Only events at
 * or above the review threshold open a readiness review; lower-confidence events are recorded and
 * watched (§4).
 */
export const CALENDAR_CONFIDENCES = ["low", "medium", "high"] as const;

export type CalendarConfidence = (typeof CALENDAR_CONFIDENCES)[number];

/**
 * How hard the expected peak is (`operational-calendar.md` §3). `expectedImpact` sets readiness
 * intensity — how early readiness begins — and never by itself authorizes any degradation (§3.1).
 */
export const CALENDAR_IMPACTS = ["low", "medium", "high"] as const;

export type CalendarImpact = (typeof CALENDAR_IMPACTS)[number];

/**
 * The preparation actions `ADR-008` allows automation to touch (`operational-calendar.md` §6):
 * cache warming, manifest warming, and reducing risky background jobs — each reversible and each
 * requiring explicit human confirmation at this stage.
 */
export const PREPARATION_ACTION_KINDS = ["warm_cache", "warm_manifest", "reduce_background_jobs"] as const;

export type PreparationActionKind = (typeof PREPARATION_ACTION_KINDS)[number];

/**
 * A durable operational calendar entry (`operational-calendar.md` §3). Every entry is durable
 * operational data (`ADR-004`), not a constant: it is one row keyed by a surrogate `id`, carrying
 * exactly the fourteen §3 fields. An ad hoc entry (`recurrence: "none"`) must carry `expiresAt`
 * (§3.1); a recurring entry must carry `recurrenceRule` (§3.1).
 */
export type CalendarEvent = {
  id: string;
  name: string;
  /** ISO-8601 instant — the start of the expected demand window. */
  windowStart: string;
  /** ISO-8601 instant — the end of the expected demand window. */
  windowEnd: string;
  /** The IANA timezone the window is expressed in; recorded, never implied (§3.1). */
  timezone: string;
  /** The geographic scope, e.g. `BD`, `BD+IN-east`; never derived from user-level tracking (§3.1). */
  region: string;
  recurrence: CalendarRecurrence;
  /** Required when `recurrence != "none"`; a human-readable expansion rule (§3.1). */
  recurrenceRule?: string;
  confidence: CalendarConfidence;
  expectedImpact: CalendarImpact;
  /** Which critical paths the peak stresses; absent rows map to an empty array. */
  criticalPaths: string[];
  /** Ad hoc only — when an entry stops being trusted (§3.1). */
  expiresAt?: string;
  owner: string;
  notes?: string;
};

/**
 * The acting user, passed into calendar use cases as plain data. `claims` is the authorization
 * source for every predicate in this module; `roles` is retained until Task 17 retires it.
 */
export type OperationalCalendarActor = {
  id: string;
  roles: UserRole[];
  claims: AccessClaims;
};

/** The create-event payload as received; `id` is stamped by the service, never supplied. */
export type CreateCalendarEventInput = {
  name: string;
  windowStart: string;
  windowEnd: string;
  timezone: string;
  region: string;
  recurrence: CalendarRecurrence;
  recurrenceRule?: string;
  confidence: CalendarConfidence;
  expectedImpact: CalendarImpact;
  criticalPaths: string[];
  expiresAt?: string;
  owner: string;
  notes?: string;
};

/**
 * A recorded preparation action — one of the three reversible §6 actions, always confirmed by a
 * human and always attributed to them. The platform only **records** the action; it never performs
 * the cache/manifest warming or the job reduction itself (§6).
 */
export type PreparationAction = {
  id: string;
  eventId: string;
  kind: PreparationActionKind;
  confirmedBy: string;
  note?: string;
  createdAt: string;
};

/** The record-action payload as received; the confirmer and timestamp are stamped by the service. */
export type RecordPreparationActionInput = {
  eventId: string;
  kind: PreparationActionKind;
  note?: string;
};

export type CalendarRepository = {
  /** Persists an event. Returns the stored record. */
  createEvent(event: CalendarEvent): Promise<CalendarEvent>;
  /** Lists every event, ordered by `windowStart` ascending. */
  listEvents(): Promise<CalendarEvent[]>;
  /**
   * How many events exist — a `COUNT(*)`. The console's readiness tally comes from this rather than
   * the (bounded) list length, so a limit can no longer understate the figure (audit D7).
   */
  countEvents(): Promise<number>;
  /** Finds one event by id, or `undefined` when no such event exists. */
  findEventById(id: string): Promise<CalendarEvent | undefined>;
  /** Persists a preparation action. Returns the stored record. */
  createAction(action: PreparationAction): Promise<PreparationAction>;
  /** Lists the actions recorded against one event, ordered by `createdAt` ascending. */
  listActionsByEvent(eventId: string): Promise<PreparationAction[]>;
};

export type CalendarStore = {
  events: CalendarEvent[];
  actions: PreparationAction[];
};
