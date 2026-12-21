import { NextRequest } from "next/server";

import { communityErrorResponse, communityJson } from "@/src/modules/community/api/community-http";
import { createReply } from "@/src/modules/community/application/community-service";
import { authErrorResponse } from "@/src/modules/identity/api/auth-http";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import { enforceApiRateLimit } from "@/src/modules/platform/application/api-rate-limit";
import { enforceTurnstile } from "@/src/modules/platform/application/turnstile-verify";

import { resolveCommunityActor } from "../../../community-actor";
import { notifyNewReply } from "../../../notify-producers";

export const runtime = "nodejs";

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const actor = await resolveCommunityActor(request);
    await enforceApiRateLimit("write", actor.id);
    const { id } = await context.params;
    const body = await request.json();
    const turnstileDenied = await enforceTurnstile(request, body, "community_post");
    if (turnstileDenied) return turnstileDenied;
    const reply = await createReply(actor, id, body);

    await notifyNewReply(actor.id, id, reply.id);

    return communityJson({ reply }, { status: 201 });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }

    return communityErrorResponse(error, request);
  }
}
