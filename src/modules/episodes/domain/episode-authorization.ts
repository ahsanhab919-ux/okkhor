import { hasScope } from "@/src/modules/identity/domain/staff-authorization";
import type { AccessClaims } from "@/src/modules/identity/domain/auth-types";
import type { Episode, EpisodeActor } from "@/src/modules/episodes/domain/episode-types";

/**
 * A member scholar prepares an episode draft. The audience check is the substance of the D5
 * decision: a staff principal — owner or admin — never authors an episode, which is what makes
 * `removedBy === authorId` a reliable way to tell a creator's trash from a staff takedown (spec §5.4).
 */
export function canPrepareEpisodes(claims: AccessClaims): boolean {
  return claims.aud === "member" && claims.roles.includes("scholar");
}

/**
 * Reviewing episode drafts — claiming, publishing, or sending back — is the staff power
 * `content-review` (spec §6.1). The owner holds every scope implicitly (`hasScope`).
 */
export function canReviewEpisodes(claims: AccessClaims): boolean {
  return hasScope(claims, "content-review");
}

/**
 * Taking an episode down — the terminal removal that labels it "Removed by Okkhor" — is the staff
 * power `moderation`, deliberately **not** the same grant as `content-review` (spec §5.4 row 3,
 * §6.1). Mirrors `canModerateContent` in the content module.
 */
export function canRemoveEpisode(claims: AccessClaims): boolean {
  return hasScope(claims, "moderation");
}

/**
 * A `content-review` holder may publish any draft; an author may publish their own. Under D5 the
 * two arms can never overlap — a staff principal is never an author — which is why they stay
 * separate branches rather than one test.
 */
export function canPublishEpisode(actor: EpisodeActor, episode: Episode): boolean {
  return (
    canReviewEpisodes(actor.claims) ||
    (episode.authorId !== undefined && episode.authorId === actor.id)
  );
}

export function canUnpublishEpisode(actor: EpisodeActor, episode: Episode): boolean {
  return canPublishEpisode(actor, episode);
}

/**
 * Who may modify an episode draft: every draft (a `content-review` holder) or one author's own
 * drafts. Another author's identifier resolves to not-found rather than forbidden, so existence is
 * not probeable (spec §5.4, decision D3).
 */
export type EpisodeScope = { kind: "all" } | { kind: "author"; authorId: string };

export function resolveEpisodeScope(actor: EpisodeActor): EpisodeScope {
  return canReviewEpisodes(actor.claims) ? { kind: "all" } : { kind: "author", authorId: actor.id };
}

export function isWithinEpisodeScope(scope: EpisodeScope, episode: Episode): boolean {
  return scope.kind === "all" ? true : episode.authorId === scope.authorId;
}
