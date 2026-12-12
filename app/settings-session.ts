import { cookies } from "next/headers";

import { getSessionFromAccessToken } from "@/src/modules/identity/application/auth-service";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import type { AccessClaims, UserProfile } from "@/src/modules/identity/domain/auth-types";
import type { SettingsActor } from "@/src/modules/settings/domain/settings-types";

export type SettingsViewer = {
  user: UserProfile;
  sessionId: string;
  /** The verified access claims: the audience, and for staff the tier and the granted scopes. */
  claims: AccessClaims;
  actor: SettingsActor;
};

/**
 * Composition-root helper: resolves the current member for the settings pages from the access-token
 * cookie. The edge middleware only checks authentication, so the member scope is applied
 * server-side by the page that needs it (`ADR-001`). Returns `undefined` for an anonymous visitor.
 */
export async function getSettingsViewer(): Promise<SettingsViewer | undefined> {
  const accessToken = (await cookies()).get(ACCESS_TOKEN_COOKIE)?.value;

  if (!accessToken) {
    return undefined;
  }

  try {
    const session = await getSessionFromAccessToken(accessToken);

    return {
      ...session,
      actor: { id: session.user.id, roles: session.user.roles },
    };
  } catch {
    return undefined;
  }
}
