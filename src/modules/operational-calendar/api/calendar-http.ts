import { NextResponse } from "next/server";

import { OperationalCalendarError } from "@/src/modules/operational-calendar/domain/calendar-errors";

export function calendarJson(data: unknown, init?: ResponseInit) {
  return NextResponse.json(data, init);
}

export function calendarErrorResponse(error: unknown) {
  if (error instanceof OperationalCalendarError) {
    return calendarJson(
      {
        error: {
          code: error.code,
          message: error.message,
        },
      },
      { status: error.status },
    );
  }

  if (error instanceof SyntaxError) {
    return calendarJson(
      {
        error: {
          code: "CALENDAR_VALIDATION_FAILED",
          message: "Request body must be valid JSON.",
        },
      },
      { status: 400 },
    );
  }

  return calendarJson(
    {
      error: {
        code: "CALENDAR_UNKNOWN",
        message: "Unexpected operational calendar service failure.",
      },
    },
    { status: 500 },
  );
}
