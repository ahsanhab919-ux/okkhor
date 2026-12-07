import { NextRequest, NextResponse } from "next/server";

import { SettingsError } from "@/src/modules/settings/domain/settings-errors";
import { apiErrorResponse } from "@/src/shared/http/api-error";

export function settingsJson(data: unknown, init?: ResponseInit) {
  return NextResponse.json(data, init);
}

export function settingsErrorResponse(error: unknown, request?: NextRequest) {
  return apiErrorResponse(error, request, {
    label: "settings",
    isDomainError: (candidate): candidate is SettingsError => candidate instanceof SettingsError,
    validationCode: "SETTINGS_VALIDATION_FAILED",
    unknownCode: "SETTINGS_UNKNOWN",
    unknownMessage: "Unexpected settings service failure.",
  });
}
