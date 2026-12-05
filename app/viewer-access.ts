import { cookies } from "next/headers";

import type { NextRequest } from "next/server";

import type { ViewerAccess } from "@/src/modules/episodes/application/playback-access";
import { getSessionFromAccessToken } from "@/src/modules/identity/application/auth-service";
import { hashDeviceId } from "@/src/modules/identity/domain/auth-devices";
import { ACCESS_TOKEN_COOKIE, DEVICE_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { getAuthRepository } from "@/src/modules/identity/infrastructure/auth-repository";
import { hasActiveAccess } from "@/src/modules/membership/application/access-service";
import { getMembershipState } from "@/src/modules/membership/application/membership-service";
import { canPlayOnDevice } from "@/src/modules/membership/domain/membership-tiers";

/** Does the member's tier permit the device behind `rawDeviceToken`? Unknown → allowed (D4). */
async function resolveDeviceAllowed(userId: string, rawDeviceToken?: string): Promise<boolean> {
  if (!rawDeviceToken) {
    return true;
  }

  const device = await getAuthRepository().getDeviceByUserAndHash(userId, hashDeviceId(rawDeviceToken));

  if (!device) {
    return true;
  }

  const state = await getMembershipState(userId);

  return canPlayOnDevice(state.status === "active" ? state.tier : undefined, device.deviceType ?? "other");
}

/**
 * Composition-root helper: resolves the viewer's membership facts for read paths that do not
 * require a session. A signed-out visitor — or a token that no longer resolves — has no access
 * (`hasActiveAccess` returns `false` for any member without an open window). Shared by the episode
 * detail route and the HLS playlist broker.
 *
 * `deviceAllowed` is the composition-root device verdict (does the member's plan permit this device
 * type?); an unclassified or unknown device fails open as `true` (D4).
 */
export async function resolveViewerAccess(request: NextRequest): Promise<ViewerAccess> {
  const accessToken = request.cookies.get(ACCESS_TOKEN_COOKIE)?.value;

  if (!accessToken) {
    return { hasActiveAccess: false };
  }

  try {
    const session = await getSessionFromAccessToken(accessToken);

    return {
      hasActiveAccess: await hasActiveAccess(session.user.id),
      deviceAllowed: await resolveDeviceAllowed(
        session.user.id,
        request.cookies.get(DEVICE_TOKEN_COOKIE)?.value,
      ),
    };
  } catch {
    return { hasActiveAccess: false };
  }
}

/** The same verdict for a server component that has no `NextRequest` (e.g. the title page). */
export async function resolveDeviceAllowedForViewer(userId: string): Promise<boolean> {
  const token = (await cookies()).get(DEVICE_TOKEN_COOKIE)?.value;

  return resolveDeviceAllowed(userId, token);
}
