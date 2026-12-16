import { cookies } from "next/headers";

import { getSessionFromAccessToken } from "@/src/modules/identity/application/auth-service";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import type { UserProfile } from "@/src/modules/identity/domain/auth-types";
import type { CurriculumActor } from "@/src/modules/curriculum/domain/curriculum-types";

export type CurriculumViewer = {
  user: UserProfile;
  sessionId: string;
  actor: CurriculumActor;
};

/**
 * Composition-root helper: resolves the current user for the curriculum console from the access-token
 * cookie. The edge middleware only checks authentication, so the `admin` curation rule is applied
 * server-side by the page that needs it (`ADR-001`). Returns `undefined` for an anonymous visitor.
 */
export async function getCurriculumViewer(): Promise<CurriculumViewer | undefined> {
  const accessToken = (await cookies()).get(ACCESS_TOKEN_COOKIE)?.value;

  if (!accessToken) {
    return undefined;
  }

  try {
    const session = await getSessionFromAccessToken(accessToken);

    return {
      ...session,
      actor: { id: session.user.id, roles: session.user.roles, claims: session.claims },
    };
  } catch {
    return undefined;
  }
}
