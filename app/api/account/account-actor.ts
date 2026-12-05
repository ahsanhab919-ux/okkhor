import type { NextRequest } from "next/server";

import { getSessionFromAccessToken } from "@/src/modules/identity/application/auth-service";
import { ACCESS_TOKEN_COOKIE, DEVICE_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { hashDeviceId } from "@/src/modules/identity/domain/auth-devices";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import type { UserRole } from "@/src/modules/identity/domain/auth-types";
import { getAuthRepository } from "@/src/modules/identity/infrastructure/auth-repository";

/** The acting member plus the trusted device they are presenting, resolved from cookies only. */
export type AccountActor = {
  id: string;
  roles: UserRole[];
  sessionId: string;
  deviceId?: string;
};

/**
 * Composition-root helper for the `/api/account/**` and `/api/playback/**` routes. The member comes
 * from the access-token cookie and the current device from the device cookie (hashed, then looked
 * up), so a body can never spoof either. Throws `AUTH_UNAUTHORIZED` (401) when unauthenticated.
 */
export async function resolveAccountActor(request: NextRequest): Promise<AccountActor> {
  const accessToken = request.cookies.get(ACCESS_TOKEN_COOKIE)?.value;

  if (!accessToken) {
    throw new AuthError("Access token is required.", "AUTH_UNAUTHORIZED", 401);
  }

  const session = await getSessionFromAccessToken(accessToken);
  const rawDeviceToken = request.cookies.get(DEVICE_TOKEN_COOKIE)?.value;
  const device = rawDeviceToken
    ? await getAuthRepository().getDeviceByUserAndHash(session.user.id, hashDeviceId(rawDeviceToken))
    : undefined;

  return {
    id: session.user.id,
    roles: session.user.roles,
    sessionId: session.sessionId,
    deviceId: device?.id,
  };
}
