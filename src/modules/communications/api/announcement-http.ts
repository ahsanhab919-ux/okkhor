import { NextResponse } from "next/server";

import { CommunicationsError } from "@/src/modules/communications/domain/announcement-errors";

export function communicationsJson(data: unknown, init?: ResponseInit) {
  return NextResponse.json(data, init);
}

export function communicationsErrorResponse(error: unknown) {
  if (error instanceof CommunicationsError) {
    return communicationsJson(
      {
        error: {
          code: error.code,
          message: error.message,
        },
      },
      { status: error.status },
    );
  }

  return communicationsJson(
    {
      error: {
        code: "COMMUNICATIONS_UNKNOWN",
        message: "Unexpected communications service failure.",
      },
    },
    { status: 500 },
  );
}
