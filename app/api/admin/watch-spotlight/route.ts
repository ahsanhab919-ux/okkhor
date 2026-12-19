import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

import { authErrorResponse } from "@/src/modules/identity/api/auth-http";
import { getSessionFromAccessToken } from "@/src/modules/identity/application/auth-service";
import {
  ACCESS_TOKEN_COOKIE,
  OWNER_ACCESS_TOKEN_COOKIE,
} from "@/src/modules/identity/domain/auth-config";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import { hasScope } from "@/src/modules/identity/domain/staff-authorization";
import {
  getWatchSpotlightDiscipline,
  setWatchSpotlightDiscipline,
} from "@/src/modules/watch-progress/infrastructure/watch-editorial-store";

export const runtime = "nodejs";

async function requireSettingsAdmin(request: NextRequest) {
  const token =
    request.cookies.get(ACCESS_TOKEN_COOKIE)?.value ||
    request.cookies.get(OWNER_ACCESS_TOKEN_COOKIE)?.value;

  if (!token) {
    throw new AuthError("Authentication is required.", "AUTH_UNAUTHORIZED", 401);
  }

  const session = await getSessionFromAccessToken(token);
  if (!hasScope(session.claims, "settings-admin")) {
    throw new AuthError(
      "You do not have permission to manage Watch spotlight settings.",
      "AUTH_FORBIDDEN",
      403,
    );
  }
  return session;
}

export async function GET(request: NextRequest) {
  try {
    await requireSettingsAdmin(request);
    const spotlightDiscipline = await getWatchSpotlightDiscipline();
    return NextResponse.json(
      { spotlightDiscipline },
      { status: 200, headers: { "cache-control": "no-store" } },
    );
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }
    throw error;
  }
}

export async function PUT(request: NextRequest) {
  try {
    const session = await requireSettingsAdmin(request);
    const body = (await request.json().catch(() => null)) as {
      spotlightDiscipline?: unknown;
    } | null;

    if (
      !body ||
      (body.spotlightDiscipline !== null &&
        body.spotlightDiscipline !== undefined &&
        typeof body.spotlightDiscipline !== "string")
    ) {
      return NextResponse.json(
        {
          error: {
            code: "INVALID_SPOTLIGHT_DISCIPLINE",
            message: "spotlightDiscipline must be a string or null.",
          },
        },
        { status: 400 },
      );
    }

    const raw = typeof body.spotlightDiscipline === "string" ? body.spotlightDiscipline.trim() : null;
    if (raw && raw.length > 80) {
      return NextResponse.json(
        {
          error: {
            code: "INVALID_SPOTLIGHT_DISCIPLINE",
            message: "spotlightDiscipline must be 80 characters or fewer.",
          },
        },
        { status: 400 },
      );
    }

    const spotlightDiscipline = await setWatchSpotlightDiscipline(raw || null, session.user.id);
    return NextResponse.json(
      { spotlightDiscipline },
      { status: 200, headers: { "cache-control": "no-store" } },
    );
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }
    throw error;
  }
}
