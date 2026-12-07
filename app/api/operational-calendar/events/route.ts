import type { NextRequest } from "next/server";

import { calendarErrorResponse, calendarJson } from "@/src/modules/operational-calendar/api/calendar-http";
import {
  createCalendarEvent,
  listCalendarEvents,
} from "@/src/modules/operational-calendar/application/calendar-service";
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
