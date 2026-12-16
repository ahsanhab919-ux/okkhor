import { randomUUID } from "node:crypto";

import { ZodError } from "zod";

import { canManageCalendar } from "@/src/modules/operational-calendar/domain/calendar-authorization";
import { OperationalCalendarError } from "@/src/modules/operational-calendar/domain/calendar-errors";
import { buildReadinessView, type CalendarReadinessViewEntry } from "@/src/modules/operational-calendar/domain/calendar-readiness";
import {
  createCalendarEventSchema,
  recordPreparationActionSchema,
  type CreateCalendarEventPayload,
  type RecordPreparationActionPayload,
} from "@/src/modules/operational-calendar/domain/calendar-schemas";
import type {
  CalendarEvent,
  CreateCalendarEventInput,
  OperationalCalendarActor,
  PreparationAction,
  RecordPreparationActionInput,
} from "@/src/modules/operational-calendar/domain/calendar-types";
import { getCalendarRepository } from "@/src/modules/operational-calendar/infrastructure/calendar-repository";

function parseCalendarSchema<T>(schema: { parse: (value: unknown) => T }, value: unknown): T {
  try {
    return schema.parse(value);
  } catch (error) {
    if (error instanceof ZodError) {
      const detail = error.issues[0]?.message || "Calendar request failed validation.";
      throw new OperationalCalendarError(detail, "CALENDAR_VALIDATION_FAILED", 400);
    }

    throw error;
  }
}

/**
 * Managing the calendar is administrator-only. The endpoints still gate on the role, but the service
 * re-checks it so no use case can be reached without it (`operational-calendar.md` §7).
 */
function requireManager(actor: OperationalCalendarActor): void {
  if (!canManageCalendar(actor.claims)) {
    throw new OperationalCalendarError(
      "Only a task manager can manage the operational calendar.",
      "CALENDAR_FORBIDDEN",
      403,
    );
  }
}

/** Validates a create payload, converting a schema failure into a 400 `CALENDAR_VALIDATION_FAILED`. */
export function parseCreateCalendarEventInput(input: unknown): CreateCalendarEventPayload {
  return parseCalendarSchema(createCalendarEventSchema, input);
}

/** Validates a record-action payload, converting a schema failure into a 400 `CALENDAR_VALIDATION_FAILED`. */
export function parseRecordPreparationActionInput(input: unknown): RecordPreparationActionPayload {
  return parseCalendarSchema(recordPreparationActionSchema, input);
}

/** Lists the operational calendar. Administrator-only. */
export async function listCalendarEvents(actor: OperationalCalendarActor): Promise<CalendarEvent[]> {
  requireManager(actor);

  return getCalendarRepository().listEvents();
}

/**
 * Records a new calendar event. It is stamped with a fresh id, then persisted
 * (`operational-calendar.md` §3, §7).
 */
export async function createCalendarEvent(
  actor: OperationalCalendarActor,
  input: CreateCalendarEventInput,
): Promise<CalendarEvent> {
  requireManager(actor);

  const parsed = parseCreateCalendarEventInput(input);
  const event: CalendarEvent = {
    id: randomUUID(),
    name: parsed.name,
    windowStart: parsed.windowStart,
    windowEnd: parsed.windowEnd,
    timezone: parsed.timezone,
    region: parsed.region,
    recurrence: parsed.recurrence,
    recurrenceRule: parsed.recurrenceRule,
    confidence: parsed.confidence,
    expectedImpact: parsed.expectedImpact,
    criticalPaths: parsed.criticalPaths,
    expiresAt: parsed.expiresAt,
    owner: parsed.owner,
    notes: parsed.notes,
  };

  return getCalendarRepository().createEvent(event);
}

/**
 * Builds the readiness view — every event with its readiness state, the fixed §5 checklist, and the
 * §6 actions — evaluated at `now`. It is a read-only summary that console pages of several areas
 * render, so it deliberately takes no scope: any authenticated caller may read it
 * (`operational-calendar.md` §4, §5, §6).
 */
export async function getReadinessView(
  actor: OperationalCalendarActor,
  now: Date = new Date(),
): Promise<CalendarReadinessViewEntry[]> {
  return buildReadinessView(await getCalendarRepository().listEvents(), now);
}

/**
 * How many calendar events are recorded — an exact `COUNT(*)`. The console reads its readiness tally
 * from this rather than the (bounded) readiness view's length (audit D7). Like `getReadinessView` it
 * takes no scope: any authenticated caller may read the count.
 */
export async function countCalendarEvents(): Promise<number> {
  return getCalendarRepository().countEvents();
}

/**
 * Records a human-confirmed, reversible preparation action against an event. The platform only
 * records the action; it never performs the warming or the job reduction itself. An unknown event id
 * is a 404 rather than a silent no-op (`operational-calendar.md` §6).
 */
export async function recordPreparationAction(
  actor: OperationalCalendarActor,
  input: RecordPreparationActionInput,
): Promise<PreparationAction> {
  requireManager(actor);

  const parsed = parseRecordPreparationActionInput(input);
  const event = await getCalendarRepository().findEventById(parsed.eventId);

  if (!event) {
    throw new OperationalCalendarError("That calendar event does not exist.", "CALENDAR_NOT_FOUND", 404);
  }

  const action: PreparationAction = {
    id: randomUUID(),
    eventId: parsed.eventId,
    kind: parsed.kind,
    confirmedBy: actor.id,
    note: parsed.note,
    createdAt: new Date().toISOString(),
  };

  return getCalendarRepository().createAction(action);
}

/** Lists the preparation actions recorded against one event. Administrator-only (`operational-calendar.md` §6). */
export async function listPreparationActions(
  actor: OperationalCalendarActor,
  eventId: string,
): Promise<PreparationAction[]> {
  requireManager(actor);

  return getCalendarRepository().listActionsByEvent(eventId);
}
