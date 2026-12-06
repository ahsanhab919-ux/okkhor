import type { NextRequest } from "next/server";

import { authErrorResponse } from "@/src/modules/identity/api/auth-http";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import { settingsErrorResponse, settingsJson } from "@/src/modules/settings/api/settings-http";
import { getPreferences, updatePreferences } from "@/src/modules/settings/application/settings-service";

import { resolveSettingsActor } from "./settings-actor";

export const runtime = "nodejs";

/**
 * The caller's own account preferences. A member who has never saved any receives the module
 * defaults, never a `404` (`settings-slice.md` §6).
 */
export async function GET(request: NextRequest) {
  try {
    const actor = await resolveSettingsActor(request);
    const preferences = await getPreferences(actor);

    return settingsJson({ preferences });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }

    return settingsErrorResponse(error, request);
  }
}

/**
 * The owner-only preferences edit: the body is a partial `MemberPreferences` and the response
 * returns the stored, complete preferences. The endpoint edits only the session's own member.
 */
export async function PATCH(request: NextRequest) {
  try {
    const actor = await resolveSettingsActor(request);
    const body = await request.json();
    const preferences = await updatePreferences(actor, body);

    return settingsJson({ preferences });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }

    return settingsErrorResponse(error, request);
  }
}
