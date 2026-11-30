import type { EpisodeActor } from "@/src/modules/episodes/domain/episode-types";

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
 * Publishing requires the explicit `episode_publishers` grant. An `admin` also passes, so the
 * platform owner can bootstrap the first publisher and approve the launch episode without a
 * chicken-and-egg grant; every other reviewer must be granted publishing permission explicitly.
 */
export function canApproveEpisodes(actor: EpisodeActor): boolean {
  return actor.canPublish || actor.roles.includes("admin");
}
