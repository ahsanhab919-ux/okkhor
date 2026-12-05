import { NextResponse } from "next/server";

import { SessionError } from "@/src/modules/sessions/domain/session-errors";

export function sessionJson(data: unknown, init?: ResponseInit) {
  return NextResponse.json(data, init);
}

export function sessionErrorResponse(error: unknown) {
  if (error instanceof SessionError) {
    return sessionJson(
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
    return sessionJson(
      {
        error: {
          code: "SESSION_VALIDATION_FAILED",
          message: "Request body must be valid JSON.",
        },
      },
      { status: 400 },
    );
  }

  return sessionJson(
    {
      error: {
        code: "SESSION_UNKNOWN",
        message: "Unexpected sessions service failure.",
      },
    },
    { status: 500 },
  );
}
