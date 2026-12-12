import { NextRequest } from "next/server";

import { authErrorResponse, authJson } from "@/src/modules/identity/api/auth-http";
import {
  grantStaffScope,
  revokeStaffScope,
} from "@/src/modules/identity/application/auth-service";

import { resolveOwnerActor } from "@/app/api/auth/owner/security-actor";

export const runtime = "nodejs";

/** Grants one curated scope to a staff account; revokes the account's sessions so it re-mints. */
export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const { actor } = await resolveOwnerActor(request);
    const { id } = await context.params;
    const body = await request.json();

    return authJson({ scopes: await grantStaffScope(actor, { ...body, userId: id }) });
  } catch (error) {
    return authErrorResponse(error, request);
  }
}

/** Revokes one curated scope from a staff account; revokes the account's sessions so it re-mints. */
export async function DELETE(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const { actor } = await resolveOwnerActor(request);
    const { id } = await context.params;
    const body = await request.json();

    return authJson({ scopes: await revokeStaffScope(actor, { ...body, userId: id }) });
  } catch (error) {
    return authErrorResponse(error, request);
  }
}
