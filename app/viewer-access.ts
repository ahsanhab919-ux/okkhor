import { cookies } from "next/headers";

import type { NextRequest } from "next/server";

import type { ViewerAccess } from "@/src/modules/episodes/application/playback-access";
import { getSessionFromAccessToken } from "@/src/modules/identity/application/auth-service";
import { hashDeviceId } from "@/src/modules/identity/domain/auth-devices";
import { ACCESS_TOKEN_COOKIE, DEVICE_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { getAuthRepository } from "@/src/modules/identity/infrastructure/auth-repository";
import { hasActiveAccess } from "@/src/modules/membership/application/access-service";
import { getMembershipState } from "@/src/modules/membership/application/membership-service";
import { canPlayOnDevice, resolveTierPolicy } from "@/src/modules/membership/domain/membership-tiers";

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
 * The viewer's access facts plus the resolved account id, when signed in. `userId` is what lets the
 * HLS broker bind a members-only playlist to the member's admitted playback stream (`§4.5-2`);
 * `maxVideoHeight` is the tier's video-quality ceiling (`M7`), present only for an active member.
 */
export type ResolvedViewerAccess = ViewerAccess & { userId?: string; maxVideoHeight?: number };

/**
 * Composition-root helper: resolves the viewer's membership facts for read paths that do not
 * require a session. A signed-out visitor — or a token that no longer resolves — has no access
 * (`hasActiveAccess` returns `false` for any member without an open window). Shared by the episode
 * detail route and the HLS playlist broker.
 *
 * `deviceAllowed` is the composition-root device verdict (does the member's plan permit this device
 * type?); an unclassified or unknown device fails open as `true` (D4). `userId` is present only when
 * the access token resolves to a live session.
 */
export async function resolveViewerAccess(request: NextRequest): Promise<ResolvedViewerAccess> {
  const accessToken = request.cookies.get(ACCESS_TOKEN_COOKIE)?.value;

  if (!accessToken) {
    return { hasActiveAccess: false };
  }

  try {
    const session = await getSessionFromAccessToken(accessToken);
    const active = await hasActiveAccess(session.user.id);

    return {
      userId: session.user.id,
      hasActiveAccess: active,
      // The tier's quality ceiling (`M7`): resolved only for an active member, so a lapsed or
      // signed-out viewer carries no plan cap (their members-only titles are denied anyway).
      maxVideoHeight: active
        ? resolveTierPolicy((await getMembershipState(session.user.id)).tier).maxVideoHeight
        : undefined,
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
