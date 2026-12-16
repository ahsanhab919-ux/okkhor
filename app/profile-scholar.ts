import type { AccessClaims, PublicProfile, UserRole } from "@/src/modules/identity/domain/auth-types";
import { getMyApplication } from "@/src/modules/verification/application/verification-service";

/**
 * Composition-root helper (`ADR-002`): attaches the member's approved scholar degrees to a
 * `PublicProfile`. `identity` never imports `verification`, so the public profile projection stays
 * verification-free and the pages compose the two here. The `scholar` block is present **only** when
 * the member holds an `approved` application; a `draft`/`submitted`/`rejected`/absent application
 * yields the profile unchanged. Only `degreeType`/`institution`/`year` are projected — never the
 * evidence URL, affiliations, portfolio, or contact fields (`WP4 §6`).
 */
export async function attachPublicScholar(
  profile: PublicProfile,
  actor: { id: string; roles: UserRole[]; claims: AccessClaims },
): Promise<PublicProfile> {
  const application = await getMyApplication(actor);

  if (application?.status !== "approved") {
    return profile;
  }

  return {
    ...profile,
    scholar: {
      degrees: application.degrees.map(({ degreeType, institution, year }) => ({ degreeType, institution, year })),
    },
  };
}
