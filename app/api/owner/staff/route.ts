import { NextRequest } from "next/server";

import {
  authErrorResponse,
  authJson,
  getClientIdentifier,
} from "@/src/modules/identity/api/auth-http";
import { enforceAuthRateLimit } from "@/src/modules/identity/application/auth-rate-limit";
import {
  inviteStaffAccount,
  listStaffDirectory,
} from "@/src/modules/identity/application/auth-service";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import { isStaffScope, type StaffScope } from "@/src/modules/identity/domain/staff-scopes";

import { resolveOwnerActor } from "@/app/api/auth/owner/security-actor";

export const runtime = "nodejs";

/** The scoped staff directory — owner only (§6.1: staff management is deliberately not assignable). */
export async function GET(request: NextRequest) {
  try {
    const { actor } = await resolveOwnerActor(request);

    return authJson({ staff: await listStaffDirectory(actor) });
  } catch (error) {
    return authErrorResponse(error, request);
  }
}

/** Creates a scoped staff account with optional initial scopes under a single fresh second factor (`freshTotp`). */
export async function POST(request: NextRequest) {
  try {
    const { actor } = await resolveOwnerActor(request);
    await enforceAuthRateLimit("ownerStaffMutation", `${actor.sub}:${getClientIdentifier(request)}`);
    const body = (await request.json()) as {
      email: string;
      displayName: string;
      temporaryPassword: string;
      freshTotp: string;
      scopes?: unknown;
    };

    let scopes: StaffScope[] | undefined;
    if (body.scopes !== undefined) {
      if (!Array.isArray(body.scopes) || !body.scopes.every((s) => typeof s === "string" && isStaffScope(s))) {
        throw new AuthError("All initial scopes must be valid staff scopes.", "AUTH_VALIDATION_FAILED", 400);
      }
      scopes = body.scopes as StaffScope[];
    }

    return authJson({ staff: await inviteStaffAccount(actor, { ...body, scopes }) });
  } catch (error) {
    return authErrorResponse(error, request);
  }
}
