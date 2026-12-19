import { NextRequest } from "next/server";

import {
  authErrorResponse,
  authJson,
  getClientIdentifier,
} from "@/src/modules/identity/api/auth-http";
import { enforceAuthRateLimit } from "@/src/modules/identity/application/auth-rate-limit";
import {
  grantStaffScope,
  replaceStaffScopes,
  revokeStaffScope,
} from "@/src/modules/identity/application/auth-service";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import { type StaffScope, isStaffScope } from "@/src/modules/identity/domain/staff-scopes";

import { resolveOwnerActor } from "@/app/api/auth/owner/security-actor";

export const runtime = "nodejs";

/**
 * The service types `scope` as `StaffScope`, but the route reads raw JSON, so the narrowing has to
 * happen here: a misspelled or missing scope would otherwise "succeed" — the grant inserts nothing
 * (and the DB constraint would only reject a bad value by erroring mid-mutation) yet the target's
 * sessions are still revoked, leaving the account signed out with no matching grant.
 */
function parseScopeInput(body: unknown): { scope: StaffScope; freshTotp: string } {
  const candidate = (body ?? {}) as { scope?: unknown; freshTotp?: unknown };

  if (typeof candidate.scope !== "string" || !isStaffScope(candidate.scope)) {
    throw new AuthError("A valid scope is required.", "AUTH_VALIDATION_FAILED", 400);
  }

  if (typeof candidate.freshTotp !== "string") {
    throw new AuthError("The code is invalid or expired.", "AUTH_VERIFICATION_INVALID", 400);
  }

  return { scope: candidate.scope, freshTotp: candidate.freshTotp };
}

/** Grants one curated scope to a staff account; revokes the account's sessions so it re-mints. */
export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const { actor } = await resolveOwnerActor(request);
    await enforceAuthRateLimit("ownerStaffMutation", `${actor.sub}:${getClientIdentifier(request)}`);
    const { id } = await context.params;
    const input = parseScopeInput(await request.json());

    return authJson({ scopes: await grantStaffScope(actor, { ...input, userId: id }) });
  } catch (error) {
    return authErrorResponse(error, request);
  }
}

/** Replaces a staff account's full scope set under one fresh TOTP; revokes active sessions. */
export async function PUT(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const { actor } = await resolveOwnerActor(request);
    await enforceAuthRateLimit("ownerStaffMutation", `${actor.sub}:${getClientIdentifier(request)}`);
    const { id } = await context.params;
    const candidate = ((await request.json()) ?? {}) as { scopes?: unknown; freshTotp?: unknown };

    if (
      !Array.isArray(candidate.scopes) ||
      !candidate.scopes.every((s) => typeof s === "string" && isStaffScope(s))
    ) {
      throw new AuthError("A valid scopes array is required.", "AUTH_VALIDATION_FAILED", 400);
    }

    if (typeof candidate.freshTotp !== "string") {
      throw new AuthError("The code is invalid or expired.", "AUTH_VERIFICATION_INVALID", 400);
    }

    return authJson({
      scopes: await replaceStaffScopes(actor, {
        userId: id,
        scopes: candidate.scopes as StaffScope[],
        freshTotp: candidate.freshTotp,
      }),
    });
  } catch (error) {
    return authErrorResponse(error, request);
  }
}

/** Revokes one curated scope from a staff account; revokes the account's sessions so it re-mints. */
export async function DELETE(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const { actor } = await resolveOwnerActor(request);
    await enforceAuthRateLimit("ownerStaffMutation", `${actor.sub}:${getClientIdentifier(request)}`);
    const { id } = await context.params;
    const input = parseScopeInput(await request.json());

    return authJson({ scopes: await revokeStaffScope(actor, { ...input, userId: id }) });
  } catch (error) {
    return authErrorResponse(error, request);
  }
}
