import { NextRequest, NextResponse } from "next/server";

import { NotificationError } from "@/src/modules/notifications/domain/notification-errors";
import { apiErrorResponse } from "@/src/shared/http/api-error";

export function notificationJson(data: unknown, init?: ResponseInit) {
  return NextResponse.json(data, init);
}

export function notificationErrorResponse(error: unknown, request?: NextRequest) {
  return apiErrorResponse(error, request, {
    label: "notifications",
    isDomainError: (candidate): candidate is NotificationError =>
      candidate instanceof NotificationError,
    validationCode: "NOTIFICATION_VALIDATION_FAILED",
    unknownCode: "NOTIFICATION_UNKNOWN",
    unknownMessage: "Unexpected notification service failure.",
  });
}
