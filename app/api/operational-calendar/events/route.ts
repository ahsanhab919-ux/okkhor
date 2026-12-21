import type { NextRequest } from "next/server";

import { calendarErrorResponse, calendarJson } from "@/src/modules/operational-calendar/api/calendar-http";
import {
  createCalendarEvent,
  listCalendarEvents,
} from "@/src/modules/operational-calendar/application/calendar-service";
import { canManageCalendar } from "@/src/modules/operational-calendar/domain/calendar-authorization";
import { OperationalCalendarError } from "@/src/modules/operational-calendar/domain/calendar-errors";
import { getSharedPostgresPool } from "@/src/modules/platform/infrastructure/postgres-config";
import { authErrorResponse } from "@/src/modules/identity/api/auth-http";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";

import { resolveOperationalCalendarActor } from "../calendar-actor";

export const runtime = "nodejs";

/**
 * Lists the operational calendar. Administrator-only; the events are ordered by `windowStart`
 * ascending (`operational-calendar.md` §3, §7).
 */
export async function GET(request: NextRequest) {
  try {
    const actor = await resolveOperationalCalendarActor(request);
    const events = await listCalendarEvents(actor);

    return calendarJson({ events });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }

    return calendarErrorResponse(error, request);
  }
}

/**
 * Records a new calendar event. Administrator-only; the event is stamped with a fresh id
 * (`operational-calendar.md` §3, §7).
 */
export async function POST(request: NextRequest) {
  try {
    const actor = await resolveOperationalCalendarActor(request);
    const body = await request.json();
    const event = await createCalendarEvent(actor, body);

    return calendarJson({ event }, { status: 201 });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }

    return calendarErrorResponse(error, request);
  }
}

/** Updates an existing operational calendar event's name, region, impact, or window. */
export async function PATCH(request: NextRequest) {
  try {
    const actor = await resolveOperationalCalendarActor(request);
    if (!canManageCalendar(actor.claims)) {
      throw new OperationalCalendarError("Only a task manager can manage the operational calendar.", "CALENDAR_FORBIDDEN", 403);
    }
    const body = (await request.json().catch(() => null)) as {
      id?: string;
      name?: string;
      region?: string;
      expectedImpact?: string;
      windowStart?: string;
      windowEnd?: string;
    } | null;

    if (!body?.id?.trim()) {
      throw new OperationalCalendarError("Event id is required.", "CALENDAR_VALIDATION_FAILED", 400);
    }

    const pool = getSharedPostgresPool();
    const res = await pool.query(
      `
        UPDATE operational_calendar_events
        SET
          name = COALESCE($2, name),
          region = COALESCE($3, region),
          expected_impact = COALESCE($4, expected_impact),
          window_start = COALESCE($5::timestamptz, window_start),
          window_end = COALESCE($6::timestamptz, window_end)
        WHERE id = $1
        RETURNING id
      `,
      [
        body.id.trim(),
        body.name?.trim() || null,
        body.region?.trim() || null,
        body.expectedImpact?.trim() || null,
        body.windowStart?.trim() || null,
        body.windowEnd?.trim() || null,
      ],
    );

    if (res.rowCount === 0) {
      throw new OperationalCalendarError("Calendar event not found.", "CALENDAR_NOT_FOUND", 404);
    }

    return calendarJson({ ok: true, id: body.id.trim() });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }
    return calendarErrorResponse(error, request);
  }
}

/** Deletes an operational calendar event by `?id=...`. */
export async function DELETE(request: NextRequest) {
  try {
    const actor = await resolveOperationalCalendarActor(request);
    if (!canManageCalendar(actor.claims)) {
      throw new OperationalCalendarError("Only a task manager can manage the operational calendar.", "CALENDAR_FORBIDDEN", 403);
    }
    const id = request.nextUrl.searchParams.get("id")?.trim() ?? "";
    if (!id) {
      throw new OperationalCalendarError("id query parameter is required.", "CALENDAR_VALIDATION_FAILED", 400);
    }
    const pool = getSharedPostgresPool();
    const res = await pool.query(`DELETE FROM operational_calendar_events WHERE id = $1`, [id]);
    if (res.rowCount === 0) {
      throw new OperationalCalendarError("Calendar event not found.", "CALENDAR_NOT_FOUND", 404);
    }
    return calendarJson({ ok: true, id });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }
    return calendarErrorResponse(error, request);
  }
}
