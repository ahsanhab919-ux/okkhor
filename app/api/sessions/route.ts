import type { NextRequest } from "next/server";

import { getPublishedItemsByIds } from "@/src/modules/content/application/content-service";
import { authErrorResponse } from "@/src/modules/identity/api/auth-http";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import { sessionErrorResponse, sessionJson } from "@/src/modules/sessions/api/session-http";
import { createSession, listSessions } from "@/src/modules/sessions/application/session-service";
import { SessionError } from "@/src/modules/sessions/domain/session-errors";
import type { CreateSessionInput } from "@/src/modules/sessions/domain/session-types";

import { resolveSessionActor } from "./session-actor";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  try {
    await resolveSessionActor(request);

    const limitParam = request.nextUrl.searchParams.get("limit");
    const limit = limitParam ? Number.parseInt(limitParam, 10) : undefined;
    const sessions = await listSessions({ limit });

    return sessionJson({ sessions });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }

    return sessionErrorResponse(error, request);
  }
}

export async function POST(request: NextRequest) {
  try {
    const actor = await resolveSessionActor(request);
    const body = (await request.json()) as CreateSessionInput;
    const researchItemId = typeof body?.researchItemId === "string" ? body.researchItemId : "";
    // The published-item check is a composition-root concern: resolve the item through content
    // before writing, so an unknown or draft item is rejected with SESSION_VALIDATION_FAILED (400).
    const published = await getPublishedItemsByIds([researchItemId]);

    if (published.length === 0) {
      throw new SessionError("The research item was not found.", "SESSION_VALIDATION_FAILED", 400);
    }

    const session = await createSession(actor, body);

    return sessionJson({ session }, { status: 201 });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }

    return sessionErrorResponse(error, request);
  }
}
