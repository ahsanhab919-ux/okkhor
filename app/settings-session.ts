import { cookies } from "next/headers";

import { getSessionFromAccessToken } from "@/src/modules/identity/application/auth-service";
import {
  ACCESS_TOKEN_COOKIE,
  OWNER_ACCESS_TOKEN_COOKIE,
} from "@/src/modules/identity/domain/auth-config";
import type { AccessClaims, UserProfile } from "@/src/modules/identity/domain/auth-types";
import { isStaff } from "@/src/modules/identity/domain/staff-authorization";
import type { SettingsActor } from "@/src/modules/settings/domain/settings-types";

export type SettingsViewer = {
  user: UserProfile;
  sessionId: string;
  /** The verified access claims: the audience, and for staff the tier and the granted scopes. */
  claims: AccessClaims;
  actor: SettingsActor;
};

async function resolveViewerFromToken(token: string | undefined): Promise<SettingsViewer | undefined> {
  if (!token) {
    return undefined;
  }

  try {
    const session = await getSessionFromAccessToken(token);

    return {
      ...session,
      actor: { id: session.user.id, roles: session.user.roles },
    };
  } catch {
    return undefined;
  }
}

/**
 * Composition-root helper: resolves the current member for the settings pages from the access-token
 * cookie. The edge middleware only checks authentication, so the member scope is applied
 * server-side by the page that needs it (`ADR-001`). Returns `undefined` for an anonymous visitor.
 */
export async function getSettingsViewer(): Promise<SettingsViewer | undefined> {
  const accessToken = (await cookies()).get(ACCESS_TOKEN_COOKIE)?.value;

  return resolveViewerFromToken(accessToken);
}

/**
 * Composition-root helper for staff surfaces (`/admin-console*`): prefers the owner cookie class
 * (`okkhor_owner_access`) and falls back to the member/admin cookie class (`okkhor_access`), so a
 * signed-in owner (even one who also holds a member session in the same browser) is admitted to
 * `/admin-console` and `/admin-console/users` without bouncing to `/auth`.
 */
export async function getStaffViewer(): Promise<SettingsViewer | undefined> {
  const jar = await cookies();
  const ownerToken = jar.get(OWNER_ACCESS_TOKEN_COOKIE)?.value;
  const memberToken = jar.get(ACCESS_TOKEN_COOKIE)?.value;

  const ownerViewer = await resolveViewerFromToken(ownerToken);
  if (ownerViewer && isStaff(ownerViewer.claims)) {
    return ownerViewer;
  }

  const memberViewer = await resolveViewerFromToken(memberToken);
  if (memberViewer) {
    return memberViewer;
  }

  return ownerViewer;
}
