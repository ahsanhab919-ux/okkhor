import { NextRequest } from "next/server";

import {
  authErrorResponse,
  authJson,
  getClientIdentifier,
} from "@/src/modules/identity/api/auth-http";
import { enforceAuthRateLimit } from "@/src/modules/identity/application/auth-rate-limit";
import { deactivateStaffAccount } from "@/src/modules/identity/application/auth-service";

import { resolveOwnerActor } from "@/app/api/auth/owner/security-actor";

export const runtime = "nodejs";

/** Deactivates a staff account and revokes its sessions; the account is never deletable (§6.4). */
export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const { actor } = await resolveOwnerActor(request);
    await enforceAuthRateLimit("ownerStaffMutation", `${actor.sub}:${getClientIdentifier(request)}`);
    const { id } = await context.params;
    const body = await request.json();

    await deactivateStaffAccount(actor, { ...body, userId: id });

    return authJson({ success: true });
  } catch (error) {
    return authErrorResponse(error, request);
  }
}
