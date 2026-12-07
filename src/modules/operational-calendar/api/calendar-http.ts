import { NextRequest, NextResponse } from "next/server";

import { OperationalCalendarError } from "@/src/modules/operational-calendar/domain/calendar-errors";
import { apiErrorResponse } from "@/src/shared/http/api-error";

export function calendarJson(data: unknown, init?: ResponseInit) {
  return NextResponse.json(data, init);
}

export function calendarErrorResponse(error: unknown, request?: NextRequest) {
  return apiErrorResponse(error, request, {
    label: "operational-calendar",
    isDomainError: (candidate): candidate is OperationalCalendarError =>
      candidate instanceof OperationalCalendarError,
    validationCode: "CALENDAR_VALIDATION_FAILED",
    unknownCode: "CALENDAR_UNKNOWN",
    unknownMessage: "Unexpected operational calendar service failure.",
  });
}
