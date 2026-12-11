import type { Episode, EpisodeActor } from "@/src/modules/episodes/domain/episode-types";

/**
 * `scholar` and `admin` may prepare episodes (save drafts, submit for review). The PRD assigns
 * episode preparation to staff; `learner` may only watch.
 */
const PREPARE_ROLES = ["scholar", "admin"] as const;

/** staff who may author an episode draft. */
export function canPrepareEpisodes(roles: readonly string[]): boolean {
  return roles.some((role) => (PREPARE_ROLES as readonly string[]).includes(role));
}

/**
 * Manual review is an administrator's job. With the separate publishing-permission system removed,
 * the review queue and the review decision are reserved for the `admin` role; an episode owner
 * publishes their own episode directly (`canPublishEpisode`) rather than through review.
 */
export function canReviewEpisodes(actor: EpisodeActor): boolean {
  return actor.roles.includes("admin");
}

/**
 * Whether `actor` may publish `episode`: an administrator may publish any episode; everyone else
 * only the episodes they own. This is the rule that stops one scholar from publishing another
 * scholar's content.
 */
export function canPublishEpisode(actor: EpisodeActor, episode: Episode): boolean {
  return actor.roles.includes("admin") || (episode.authorId !== undefined && episode.authorId === actor.id);
}

/**
 * Whether `actor` may unpublish `episode` — the same owner-or-administrator rule as publishing, so an
 * owner can retract their own episode and an administrator can retract any.
 */
export function canUnpublishEpisode(actor: EpisodeActor, episode: Episode): boolean {
  return canPublishEpisode(actor, episode);
}

/**
 * Whether `actor` may take `episode` down. A takedown is the administrator's copyright/abuse/policy
 * power and is never delegated to an episode owner.
 */
export function canRemoveEpisode(actor: EpisodeActor): boolean {
  return actor.roles.includes("admin");
}

/** Who may modify an episode draft: every draft (admin) or one author's own drafts. */
export type EpisodeScope = { kind: "all" } | { kind: "author"; authorId: string };

/**
 * The single authorization choke point for draft mutations. An administrator may modify every
 * episode; every other actor may modify only the drafts they own (mirrors the content module's
 * `resolveContentScope`).
 */
export function resolveEpisodeScope(actor: EpisodeActor): EpisodeScope {
  return actor.roles.includes("admin") ? { kind: "all" } : { kind: "author", authorId: actor.id };
}

/**
 * Whether `episode` is modifiable under `scope`. An episode with no `authorId` is out of scope for
 * every author scope, so it is editable by an administrator only — it cannot be attributed.
 */
export function isWithinEpisodeScope(scope: EpisodeScope, episode: Episode): boolean {
  return scope.kind === "all" ? true : episode.authorId === scope.authorId;
}
