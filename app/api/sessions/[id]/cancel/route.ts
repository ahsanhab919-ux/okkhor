import type { NextRequest } from "next/server";

import { authErrorResponse } from "@/src/modules/identity/api/auth-http";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import { sessionErrorResponse, sessionJson } from "@/src/modules/sessions/api/session-http";
import { cancelSession } from "@/src/modules/sessions/application/session-service";

import { resolveSessionActor } from "../../session-actor";
import { notifySessionCancelled } from "../../session-notify";

export const runtime = "nodejs";

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const actor = await resolveSessionActor(request);
    const { id } = await context.params;
    const session = await cancelSession(actor, id);

    await notifySessionCancelled(actor.id, session);

    return sessionJson({ session });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }

    return sessionErrorResponse(error, request);
  }
}
