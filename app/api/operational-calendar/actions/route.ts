import type { NextRequest } from "next/server";

import { calendarErrorResponse, calendarJson } from "@/src/modules/operational-calendar/api/calendar-http";
import {
  listPreparationActions,
  recordPreparationAction,
} from "@/src/modules/operational-calendar/application/calendar-service";
import { authErrorResponse } from "@/src/modules/identity/api/auth-http";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";

import { resolveOperationalCalendarActor } from "../calendar-actor";

export const runtime = "nodejs";

/**
 * Lists the preparation actions recorded against one event, named by the `eventId` query parameter.
 * Administrator-only (`operational-calendar.md` §6).
 */
export async function GET(request: NextRequest) {
  try {
    const actor = await resolveOperationalCalendarActor(request);
    const eventId = request.nextUrl.searchParams.get("eventId") ?? "";
    const actions = await listPreparationActions(actor, eventId);

    return calendarJson({ actions });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }

    return calendarErrorResponse(error, request);
  }
}

/**
 * Records a human-confirmed, reversible preparation action against an event. Administrator-only; the
 * platform records the action but never performs it (`operational-calendar.md` §6).
 */
export async function POST(request: NextRequest) {
  try {
    const actor = await resolveOperationalCalendarActor(request);
    const body = await request.json();
    const action = await recordPreparationAction(actor, body);

    return calendarJson({ action }, { status: 201 });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }

    return calendarErrorResponse(error, request);
  }
}
