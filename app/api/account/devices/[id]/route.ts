import type { NextRequest } from "next/server";

import { authErrorResponse, authJson } from "@/src/modules/identity/api/auth-http";
import { renameDevice, revokeDevice } from "@/src/modules/identity/application/device-service";

import { resolveAccountActor } from "../../account-actor";

export const runtime = "nodejs";

/** Renames one of the caller's own devices; a blank or over-long name is a 400 (`§4.4`). */
export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const actor = await resolveAccountActor(request);
    const { id } = await context.params;
    const body = (await request.json()) as { name?: unknown };
    const name = typeof body?.name === "string" ? body.name : "";
    const device = await renameDevice({ id: actor.id }, id, name);

    return authJson({ device });
  } catch (error) {
    return authErrorResponse(error, request);
  }
}

/**
 * Signs one device out — revokes the device's sessions and deletes the device row (`§4.4`). An
 * unknown or foreign id is `AUTH_DEVICE_NOT_FOUND` (404), so the route cannot probe for foreign ids.
 */
export async function DELETE(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const actor = await resolveAccountActor(request);
    const { id } = await context.params;
    await revokeDevice({ id: actor.id }, id);

    return authJson({ revoked: id });
  } catch (error) {
    return authErrorResponse(error, request);
  }
}
