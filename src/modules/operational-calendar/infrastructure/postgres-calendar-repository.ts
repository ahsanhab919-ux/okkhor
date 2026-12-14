import type { Pool } from "pg";

import type {
  CalendarConfidence,
  CalendarEvent,
  CalendarImpact,
  CalendarRecurrence,
  CalendarRepository,
  PreparationAction,
  PreparationActionKind,
} from "@/src/modules/operational-calendar/domain/calendar-types";
import { getSharedPostgresPool } from "@/src/modules/platform/infrastructure/postgres-config";

type PostgresCalendarEventRow = {
  id: string;
  name: string;
  window_start: Date | string;
  window_end: Date | string;
  timezone: string;
  region: string;
  recurrence: CalendarRecurrence;
  recurrence_rule: string | null;
  confidence: CalendarConfidence;
  expected_impact: CalendarImpact;
  critical_paths: string[];
  expires_at: Date | string | null;
  owner: string;
  notes: string | null;
};

type PostgresCalendarActionRow = {
  id: string;
  event_id: string;
  kind: PreparationActionKind;
  confirmed_by: string;
  note: string | null;
  created_at: Date | string;
};

const EVENT_COLUMNS =
  "id, name, window_start, window_end, timezone, region, recurrence, recurrence_rule, confidence, expected_impact, critical_paths, expires_at, owner, notes";

const ACTION_COLUMNS = "id, event_id, kind, confirmed_by, note, created_at";

declare global {
  var __okkhorPostgresCalendarRepository: CalendarRepository | undefined;
}

/** Renders a `timestamptz` (a `Date` from `pg`) or a stored string as an ISO-8601 instant. */
function toIso(value: Date | string | null): string | undefined {
  if (value === null || value === undefined) {
    return undefined;
  }

  return value instanceof Date ? value.toISOString() : value;
}

function toIsoRequired(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : value;
}

function mapEventRow(row: PostgresCalendarEventRow): CalendarEvent {
  return {
    id: row.id,
    name: row.name,
    windowStart: toIsoRequired(row.window_start),
    windowEnd: toIsoRequired(row.window_end),
    timezone: row.timezone,
    region: row.region,
    recurrence: row.recurrence,
    recurrenceRule: row.recurrence_rule ?? undefined,
    confidence: row.confidence,
    expectedImpact: row.expected_impact,
    criticalPaths: row.critical_paths ?? [],
    expiresAt: toIso(row.expires_at),
    owner: row.owner,
    notes: row.notes ?? undefined,
  };
}

function mapActionRow(row: PostgresCalendarActionRow): PreparationAction {
  return {
    id: row.id,
    eventId: row.event_id,
    kind: row.kind,
    confirmedBy: row.confirmed_by,
    note: row.note ?? undefined,
    createdAt: toIsoRequired(row.created_at),
  };
}

function getPool() {
  return getSharedPostgresPool();
}

/**
 * Ceiling for the readiness list. The settings page renders a screen of events, and the console's
 * readiness tally now comes from `countEvents` rather than the list length, so a limit can no longer
 * understate the figure (audit D7).
 */
const EVENT_LIST_LIMIT = 200;

function createPostgresCalendarRepository(pool: Pool): CalendarRepository {
  return {
    async createEvent(event) {
      const result = await pool.query<PostgresCalendarEventRow>(
        `
          INSERT INTO operational_calendar_events (${EVENT_COLUMNS})
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
          RETURNING ${EVENT_COLUMNS}
        `,
        [
          event.id,
          event.name,
          event.windowStart,
          event.windowEnd,
          event.timezone,
          event.region,
          event.recurrence,
          event.recurrenceRule ?? null,
          event.confidence,
          event.expectedImpact,
          event.criticalPaths,
          event.expiresAt ?? null,
          event.owner,
          event.notes ?? null,
        ],
      );

      return result.rows[0] ? mapEventRow(result.rows[0]) : event;
    },
    async listEvents() {
      const result = await pool.query<PostgresCalendarEventRow>(
        `
          SELECT ${EVENT_COLUMNS}
          FROM operational_calendar_events
          ORDER BY window_start ASC, id ASC
          LIMIT $1
        `,
        [EVENT_LIST_LIMIT],
      );

      return result.rows.map(mapEventRow);
    },
    async countEvents() {
      const result = await pool.query<{ count: string }>(
        "SELECT COUNT(*)::text AS count FROM operational_calendar_events",
      );

      return Number(result.rows[0]?.count ?? "0");
    },
    async findEventById(id) {
      const result = await pool.query<PostgresCalendarEventRow>(
        `
          SELECT ${EVENT_COLUMNS}
          FROM operational_calendar_events
          WHERE id = $1
        `,
        [id],
      );

      return result.rows[0] ? mapEventRow(result.rows[0]) : undefined;
    },
    async createAction(action) {
      const result = await pool.query<PostgresCalendarActionRow>(
        `
          INSERT INTO operational_calendar_actions (${ACTION_COLUMNS})
          VALUES ($1, $2, $3, $4, $5, $6)
          RETURNING ${ACTION_COLUMNS}
        `,
        [action.id, action.eventId, action.kind, action.confirmedBy, action.note ?? null, action.createdAt],
      );

      return result.rows[0] ? mapActionRow(result.rows[0]) : action;
    },
    async listActionsByEvent(eventId) {
      const result = await pool.query<PostgresCalendarActionRow>(
        `
          SELECT ${ACTION_COLUMNS}
          FROM operational_calendar_actions
          WHERE event_id = $1
          ORDER BY created_at ASC, id ASC
        `,
        [eventId],
      );

      return result.rows.map(mapActionRow);
    },
  };
}

export function getPostgresCalendarRepository(): CalendarRepository {
  if (!globalThis.__okkhorPostgresCalendarRepository) {
    globalThis.__okkhorPostgresCalendarRepository = createPostgresCalendarRepository(getPool());
  }

  return globalThis.__okkhorPostgresCalendarRepository;
}
