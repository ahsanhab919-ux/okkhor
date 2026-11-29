import { NextResponse } from "next/server";

import { SettingsError } from "@/src/modules/settings/domain/settings-errors";

export function settingsJson(data: unknown, init?: ResponseInit) {
  return NextResponse.json(data, init);
}

export function settingsErrorResponse(error: unknown) {
  if (error instanceof SettingsError) {
    return settingsJson(
      {
        error: {
          code: error.code,
          message: error.message,
        },
      },
      { status: error.status },
    );
  }

  return settingsJson(
    {
      error: {
        code: "SETTINGS_UNKNOWN",
        message: "Unexpected settings service failure.",
      },
    },
    { status: 500 },
  );
}
