import type { NextRequest } from "next/server";

import { authErrorResponse } from "@/src/modules/identity/api/auth-http";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import { sessionErrorResponse, sessionJson } from "@/src/modules/sessions/api/session-http";
import { setRsvp } from "@/src/modules/sessions/application/session-service";
import type { SetRsvpInput } from "@/src/modules/sessions/domain/session-types";

import { resolveSessionActor } from "../../session-actor";
import { notifySessionConfirmed } from "../../session-notify";

export const runtime = "nodejs";

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const actor = await resolveSessionActor(request);
    const { id } = await context.params;
    const body = (await request.json()) as SetRsvpInput;
    const rsvp = await setRsvp(actor, id, body);

    if (rsvp.status === "going") {
      await notifySessionConfirmed(actor.id, id);
    }

    return sessionJson({ rsvp });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }

    return sessionErrorResponse(error, request);
  }
}
