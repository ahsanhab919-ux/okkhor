import type { NextRequest } from "next/server";

import { calendarErrorResponse, calendarJson } from "@/src/modules/operational-calendar/api/calendar-http";
import { getReadinessView } from "@/src/modules/operational-calendar/application/calendar-service";
import { authErrorResponse } from "@/src/modules/identity/api/auth-http";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";

import { resolveOperationalCalendarActor } from "../calendar-actor";

export const runtime = "nodejs";

/**
 * Returns the readiness view: every event with its readiness state, the fixed §5 checklist, and the
 * §6 actions. Administrator-only (`operational-calendar.md` §4, §5, §6).
 */
export async function GET(request: NextRequest) {
  try {
    const actor = await resolveOperationalCalendarActor(request);
    const view = await getReadinessView(actor);

    return calendarJson({ view });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }

    return calendarErrorResponse(error, request);
  }
}
