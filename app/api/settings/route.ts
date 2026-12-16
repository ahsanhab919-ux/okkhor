import type { NextRequest } from "next/server";

import { authErrorResponse } from "@/src/modules/identity/api/auth-http";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import { THEME_COOKIE } from "@/src/modules/experience/ui/consumer/theme";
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

/** One year, matching the locale cookie (`locale-actions.ts`) and the client theme writer. */
const THEME_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

/**
 * The owner-only preferences edit: the body is a partial `MemberPreferences` and the response
 * returns the stored, complete preferences. The endpoint edits only the session's own member.
 *
 * When the saved preferences carry a theme, the response mirrors it into the `okkhor_theme` cookie:
 * the pre-paint script reads that cookie, so without it a member who picks "light" would still boot
 * dark on the next document until the shell's reconcile fetch lands (`settings-slice.md` §4). It is
 * non-httpOnly and `SameSite=Lax`, so the client toggle can overwrite it directly.
 */
export async function PATCH(request: NextRequest) {
  try {
    const actor = await resolveSettingsActor(request);
    const body = await request.json();
    const preferences = await updatePreferences(actor, body);

    return settingsJson(
      { preferences },
      {
        headers: {
          "set-cookie": `${THEME_COOKIE}=${preferences.theme}; Path=/; Max-Age=${THEME_COOKIE_MAX_AGE}; SameSite=Lax`,
        },
      },
    );
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }

    return settingsErrorResponse(error, request);
  }
}
