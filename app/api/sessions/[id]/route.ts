import type { NextRequest } from "next/server";

import { authErrorResponse } from "@/src/modules/identity/api/auth-http";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import { sessionErrorResponse, sessionJson } from "@/src/modules/sessions/api/session-http";
import { getSessionDetail, updateSession } from "@/src/modules/sessions/application/session-service";
import type { UpdateSessionInput } from "@/src/modules/sessions/domain/session-types";

import { resolveSessionActor } from "../session-actor";
import { notifySessionUpdated } from "../session-notify";

export const runtime = "nodejs";

export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const actor = await resolveSessionActor(request);
    const { id } = await context.params;
    const session = await getSessionDetail(actor, id);

    return sessionJson({ session });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }

    return sessionErrorResponse(error, request);
  }
}

export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const actor = await resolveSessionActor(request);
    const { id } = await context.params;
    const body = (await request.json()) as UpdateSessionInput;
    const { session, scheduledAtChanged } = await updateSession(actor, id, body);

    if (scheduledAtChanged) {
      await notifySessionUpdated(actor.id, session);
    }

    return sessionJson({ session });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }

    return sessionErrorResponse(error, request);
  }
}
