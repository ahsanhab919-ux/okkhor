import { randomUUID } from "node:crypto";

import { ZodError } from "zod";

import { createContentAuditRecord } from "@/src/modules/audit/application/audit-service";
import type { ContentAuditRecord } from "@/src/modules/audit/domain/audit-types";
import {
  resolvePlaybackAccess,
  type PlaybackAccessDecision,
  type ViewerAccess,
} from "@/src/modules/episodes/application/playback-access";
import {
  canPrepareEpisodes,
  canPublishEpisode,
  canRemoveEpisode,
  canReviewEpisodes,
  canUnpublishEpisode,
  isWithinEpisodeScope,
  resolveEpisodeScope,
} from "@/src/modules/episodes/domain/episode-authorization";
import { EpisodeError } from "@/src/modules/episodes/domain/episode-errors";
import {
  createEpisodeSchema,
  publishingPreferenceSchema,
  removeEpisodeSchema,
  reviewEpisodeSchema,
  updateEpisodeSchema,
} from "@/src/modules/episodes/domain/episode-schemas";
import {
  canEditEpisode,
  canPublishFromStatus,
  canReviewEpisode,
  missingPublishRequirements,
  resolveEpisodeRemovalKind,
} from "@/src/modules/episodes/domain/episode-state";
import {
  EPISODE_STATUSES,
  type CreateEpisodeInput,
  type Episode,
  type EpisodeActor,
  type EpisodeCursor,
  type EpisodeStatus,
  type PublishingPreference,
  type ResolvedEpisodeVideo,
  type ReviewEpisodeInput,
  type UpdateEpisodeInput,
} from "@/src/modules/episodes/domain/episode-types";
import { getEpisodeRepository } from "@/src/modules/episodes/infrastructure/episode-repository";

export const DEFAULT_EPISODE_PAGE_SIZE = 20;
export const MAX_EPISODE_PAGE_SIZE = 50;

/**
 * The one provider that may back a members-only episode. The Cloudflare Stream lane mints a playback
 * token with no server-enforceable quality cap, so a paid title must be delivered through the
 * self-hosted HLS lane, whose broker caps every variant to the viewer's plan (`M6`/`M7`) and binds
 * the delivery to the member's device (`M8`). A `free` episode is unrestricted. Mirrors
 * `HLS_VIDEO_PROVIDER` (`src/modules/media/application/hls-playlist.ts`) without importing media
 * code into this module.
 */
const PAID_VIDEO_PROVIDER = "hls";

function parseEpisodeSchema<T>(schema: { parse: (value: unknown) => T }, value: unknown): T {
  try {
    return schema.parse(value);
  } catch (error) {
    if (error instanceof ZodError) {
      const detail = error.issues[0]?.message || "Episode request failed validation.";
      throw new EpisodeError(detail, "EPISODE_VALIDATION_FAILED", 400);
    }

    throw error;
  }
}

function assertCanPrepare(actor: EpisodeActor) {
  if (!canPrepareEpisodes(actor.claims)) {
    throw new EpisodeError("You do not have permission to prepare episodes.", "EPISODE_FORBIDDEN", 403);
  }
}

function assertCanReview(actor: EpisodeActor) {
  if (!canReviewEpisodes(actor.claims)) {
    throw new EpisodeError("You do not have permission to review episodes.", "EPISODE_FORBIDDEN", 403);
  }
}

/**
 * The publish invariant: a published episode must carry a resolved, ownership-checked video link and
 * the editorial framing (discipline and both research-note languages), and a `members_only` episode
 * must be delivered through the capped HLS lane. This mirrors the database CHECK constraints —
 * `episodes_check`, `episodes_published_editorial_check` — so a bad direct caller fails here with a
 * readable message rather than at the database, and it closes the quality-leak vector where a paid
 * title was served through a lane that cannot enforce the viewer's plan cap.
 */
function assertPublishInvariant(episode: Episode) {
  if (episode.status !== "published") {
    return;
  }

  const missing = missingPublishRequirements(episode);

  if (missing.length > 0) {
    throw new EpisodeError(
      `An episode cannot be published without: ${missing.join(", ")}.`,
      "EPISODE_VALIDATION_FAILED",
      400,
    );
  }

  if (!episode.videoProvider || !episode.videoReference) {
    throw new EpisodeError(
      "An episode cannot be published without a resolved video link.",
      "EPISODE_VALIDATION_FAILED",
      400,
    );
  }

  // Gated, capped delivery: a paid title must go through the HLS lane, where the broker enforces the
  // viewer's plan ceiling. A lanes that cannot cap quality (Cloudflare Stream today) would leak the
  // top rung to a lower-tier member, so it is refused outright.
  if (episode.accessLevel === "members_only" && episode.videoProvider !== PAID_VIDEO_PROVIDER) {
    throw new EpisodeError(
      `A members-only episode must be delivered through the ${PAID_VIDEO_PROVIDER} pipeline.`,
      "EPISODE_VALIDATION_FAILED",
      400,
    );
  }
}

/**
 * Guards the video link handed in by the composition root: a payload that names a `videoAssetId`
 * must arrive with a matching, ownership-checked resolved link. This keeps the only video a client
 * can set one the episode's owner actually uploaded — a bare asset id can never enter the store.
 */
function assertVideoLinkConsistent(
  videoAssetId: string | undefined,
  video: ResolvedEpisodeVideo | undefined,
) {
  if (videoAssetId && (!video || video.videoAssetId !== videoAssetId)) {
    throw new EpisodeError(
      "The linked video could not be resolved to an asset you own.",
      "EPISODE_VALIDATION_FAILED",
      400,
    );
  }
}

/**
 * Applies a resolved video link to an episode. The provider and delivery reference are always the
 * server-derived values from the ownership-checked asset, never anything a client supplied.
 */
function applyVideoLink(episode: Episode, video: ResolvedEpisodeVideo | undefined): Episode {
  if (!video) {
    return episode;
  }

  return {
    ...episode,
    videoAssetId: video.videoAssetId,
    videoProvider: video.videoProvider,
    videoReference: video.videoReference,
  };
}

/** The ledger row for a publish, unpublish, or takedown, written with the state change. */
function episodeAuditRecord(
  action: "episode.published" | "episode.unpublished" | "episode.removed",
  actor: EpisodeActor,
  episode: Episode,
  reason?: string,
): ContentAuditRecord {
  return createContentAuditRecord({
    entityType: "episode",
    entityId: episode.id,
    action,
    actorId: actor.id,
    reason,
    details: {
      title: episode.title,
      status: episode.status,
      accessLevel: episode.accessLevel,
    },
  });
}

function conflict(message: string) {
  return new EpisodeError(message, "EPISODE_CONFLICT", 409);
}

function notFound() {
  return new EpisodeError("Episode was not found.", "EPISODE_NOT_FOUND", 404);
}

function normalizeLimit(limit?: number) {
  if (!limit || !Number.isFinite(limit) || limit <= 0) {
    return DEFAULT_EPISODE_PAGE_SIZE;
  }

  return Math.min(Math.floor(limit), MAX_EPISODE_PAGE_SIZE);
}

export function encodeEpisodeCursor(cursor: EpisodeCursor) {
  return Buffer.from(`${cursor.publishedAt}|${cursor.id}`, "utf8").toString("base64url");
}

export function decodeEpisodeCursor(value: string): EpisodeCursor {
  const decoded = Buffer.from(value, "base64url").toString("utf8");
  const separatorIndex = decoded.lastIndexOf("|");

  if (separatorIndex <= 0 || separatorIndex === decoded.length - 1) {
    throw new EpisodeError("Pagination cursor is invalid.", "EPISODE_INVALID_CURSOR", 400);
  }

  return {
    publishedAt: decoded.slice(0, separatorIndex),
    id: decoded.slice(separatorIndex + 1),
  };
}

export type ListPublishedEpisodesInput = {
  limit?: number;
  cursor?: string;
};

/**
 * The public projection: the catalog and the public detail never expose the staff-only editorial
 * brief or the reviewer's note, even though the domain entity carries them.
 */
function toPublicEpisode(episode: Episode): Episode {
  return { ...episode, editorialBrief: undefined, reviewNote: undefined };
}

/**
 * The HTTP-facing page shape: the cursor is an opaque string here, not the domain `EpisodeCursor`.
 * Encoding and decoding happen only at this boundary.
 */
export type PublishedEpisodePage = {
  episodes: Episode[];
  nextCursor?: string;
};

/** The public catalog: published episodes only, newest-published first. No actor required. */
export async function listPublishedEpisodes(
  input: ListPublishedEpisodesInput = {},
): Promise<PublishedEpisodePage> {
  const result = await getEpisodeRepository().listPublishedEpisodes({
    limit: normalizeLimit(input.limit),
    cursor: input.cursor ? decodeEpisodeCursor(input.cursor) : undefined,
  });

  return {
    episodes: result.episodes.map(toPublicEpisode),
    nextCursor: result.nextCursor ? encodeEpisodeCursor(result.nextCursor) : undefined,
  };
}

/** A single published episode — the public detail path. No actor required. */
export async function getPublishedEpisode(id: string): Promise<Episode> {
  const episode = await getEpisodeRepository().getPublishedEpisodeById(id);

  if (!episode) {
    throw notFound();
  }

  return toPublicEpisode(episode);
}

/** One published episode plus the viewer's access decision for it. */
export type ViewerEpisode = {
  episode: Episode;
  playback: PlaybackAccessDecision;
};

/**
 * The access-aware public detail: the same public projection as `getPublishedEpisode`, but for a
 * members-only episode the video fields are stripped for a viewer who is not allowed to watch, so
 * the server never hands an unauthorized caller a playable reference (`ADR-002`).
 */
export async function getPublishedEpisodeForViewer(
  id: string,
  viewer: ViewerAccess,
): Promise<ViewerEpisode> {
  const episode = await getEpisodeRepository().getPublishedEpisodeById(id);

  if (!episode) {
    throw notFound();
  }

  const playback = resolvePlaybackAccess(episode, viewer);
  const projected = toPublicEpisode(episode);

  return {
    episode: playback.allowed
      ? projected
      : {
          ...projected,
          videoAssetId: undefined,
          videoProvider: undefined,
          videoReference: undefined,
        },
    playback,
  };
}

/**
 * The editorial workspace list, newest-edited first. An administrator sees every episode; a scholar
 * sees only the episodes they own, so another scholar's unpublished draft is never visible to them.
 */
export async function listEpisodes(actor: EpisodeActor): Promise<Episode[]> {
  if (!canPrepareEpisodes(actor.claims) && !canReviewEpisodes(actor.claims)) {
    throw new EpisodeError("You do not have permission to view the episode workspace.", "EPISODE_FORBIDDEN", 403);
  }

  const episodes = await getEpisodeRepository().listEpisodes();

  return canReviewEpisodes(actor.claims)
    ? episodes
    : episodes.filter((episode) => episode.authorId === actor.id);
}

/**
 * The episodes linked to a set of research items — the creator-scoped read a scholar's Analytics
 * uses to resolve the episodes for the titles they published. An administrator sees every match; a
 * scholar only their own. Staff only; an empty input matches nothing.
 */
export async function listEpisodesByResearchItemIds(
  actor: EpisodeActor,
  researchItemIds: string[],
): Promise<Episode[]> {
  if (!canPrepareEpisodes(actor.claims) && !canReviewEpisodes(actor.claims)) {
    throw new EpisodeError("You do not have permission to view the episode workspace.", "EPISODE_FORBIDDEN", 403);
  }

  const episodes = await getEpisodeRepository().listEpisodesByResearchItemIds(researchItemIds);

  return canReviewEpisodes(actor.claims)
    ? episodes
    : episodes.filter((episode) => episode.authorId === actor.id);
}

/**
 * The ids of the episodes linked to one research item — the member-safe read the watch-history
 * removal composes. It deliberately takes **no actor** and returns ids only: it is the ungated
 * sibling of `listEpisodesByResearchItemIds`, which is staff-only, and it discloses nothing beyond
 * what the published surface already implies. An item with no episodes yields `[]`.
 */
export async function listEpisodeIdsByResearchItemId(researchItemId: string): Promise<string[]> {
  return getEpisodeRepository().listEpisodeIdsByResearchItemId(researchItemId);
}

/**
 * The review queue: every episode regardless of status, newest-edited first, optionally narrowed to
 * a single status. Administrators only.
 */
export async function listEpisodesForReview(actor: EpisodeActor, status?: string): Promise<Episode[]> {
  assertCanReview(actor);

  if (status && !EPISODE_STATUSES.includes(status as EpisodeStatus)) {
    throw new EpisodeError("Unknown episode status filter.", "EPISODE_VALIDATION_FAILED", 400);
  }

  const episodes = await getEpisodeRepository().listEpisodes();

  return status ? episodes.filter((episode) => episode.status === status) : episodes;
}

/** One episode for review, regardless of status. Administrators only. */
export async function getEpisodeForReview(actor: EpisodeActor, id: string): Promise<Episode> {
  assertCanReview(actor);

  const episode = await getEpisodeRepository().getEpisodeById(id);

  if (!episode) {
    throw notFound();
  }

  return episode;
}

/**
 * Create a draft (or submit for review). The optional `video` is the ownership-checked link the
 * composition root resolved from the client's `videoAssetId`; the service never trusts a
 * client-supplied provider or reference.
 */
export async function createEpisode(
  actor: EpisodeActor,
  input: CreateEpisodeInput,
  video?: ResolvedEpisodeVideo,
): Promise<Episode> {
  assertCanPrepare(actor);

  const parsed = parseEpisodeSchema(createEpisodeSchema, input);
  assertVideoLinkConsistent(parsed.videoAssetId, video);

  const now = new Date().toISOString();
  const episode = applyVideoLink(
    {
      id: randomUUID(),
      researchItemId: parsed.researchItemId,
      authorId: actor.id,
      title: parsed.title,
      description: parsed.description,
      narrationLanguage: parsed.narrationLanguage,
      accessLevel: parsed.accessLevel,
      videoAssetId: undefined,
      videoProvider: undefined,
      videoReference: undefined,
      durationSeconds: parsed.durationSeconds,
      discipline: parsed.discipline,
      notesEn: parsed.notesEn,
      notesBn: parsed.notesBn,
      editorialBrief: parsed.editorialBrief,
      coverAssetId: parsed.coverAssetId,
      tags: parsed.tags ?? [],
      captionTracks: parsed.captionTracks ?? [],
      status: parsed.status,
      approvedBy: undefined,
      publishedAt: undefined,
      reviewedAt: undefined,
      reviewNote: undefined,
      removedAt: undefined,
      removedBy: undefined,
      removalReason: undefined,
      createdAt: now,
      updatedAt: now,
    },
    video,
  );

  await getEpisodeRepository().saveEpisode(episode);

  return episode;
}

/**
 * A staff edit of a draft (or an episode sent back for changes). The payload may only move the
 * status to `draft` or `submitted`; an owner publishes through `publishEpisode`. Submitting clears
 * the previous review so a resubmission reads as fresh. The optional `video` is the
 * ownership-checked link the composition root resolved from the client's `videoAssetId`.
 */
export async function updateEpisode(
  actor: EpisodeActor,
  id: string,
  input: UpdateEpisodeInput,
  video?: ResolvedEpisodeVideo,
): Promise<Episode> {
  // A draft is editable by its author (`canPrepareEpisodes`) or by a `content-review` holder — the
  // same two arms the per-draft scope check below already distinguishes, since `resolveEpisodeScope`
  // widens the reachable scope to "all" for a reviewer. Using `assertCanPrepare` alone here would
  // refuse every staff reviewer before the scope check could ever admit them.
  if (!canPrepareEpisodes(actor.claims) && !canReviewEpisodes(actor.claims)) {
    throw new EpisodeError("You do not have permission to prepare episodes.", "EPISODE_FORBIDDEN", 403);
  }

  const parsed = parseEpisodeSchema(updateEpisodeSchema, input);
  const repository = getEpisodeRepository();
  const existing = await repository.getEpisodeById(id);

  if (!existing) {
    throw notFound();
  }

  // Per-draft ownership: only the owner or an administrator may edit. Missing and out-of-scope
  // both resolve to the same not-found error so a non-owner cannot probe for a draft's existence.
  if (!isWithinEpisodeScope(resolveEpisodeScope(actor), existing)) {
    throw notFound();
  }

  if (!canEditEpisode(existing.status)) {
    throw conflict("An episode that is in review, published, or removed cannot be edited.");
  }

  if (parsed.updatedAt && parsed.updatedAt !== existing.updatedAt) {
    throw conflict("The episode was changed by another editor. Reload it and try again.");
  }

  assertVideoLinkConsistent(parsed.videoAssetId, video);

  const now = new Date().toISOString();
  const nextStatus = parsed.status ?? existing.status;
  const isSubmitTransition = nextStatus === "submitted";
  const updated = applyVideoLink(
    {
      ...existing,
      researchItemId: parsed.researchItemId ?? existing.researchItemId,
      title: parsed.title ?? existing.title,
      description: parsed.description ?? existing.description,
      narrationLanguage: parsed.narrationLanguage ?? existing.narrationLanguage,
      accessLevel: parsed.accessLevel ?? existing.accessLevel,
      durationSeconds: parsed.durationSeconds ?? existing.durationSeconds,
      discipline: parsed.discipline ?? existing.discipline,
      notesEn: parsed.notesEn ?? existing.notesEn,
      notesBn: parsed.notesBn ?? existing.notesBn,
      editorialBrief: parsed.editorialBrief ?? existing.editorialBrief,
      coverAssetId: parsed.coverAssetId ?? existing.coverAssetId,
      tags: parsed.tags ?? existing.tags,
      captionTracks: parsed.captionTracks ?? existing.captionTracks,
      status: nextStatus,
      // A submission clears the previous review; a plain save keeps whatever was recorded.
      reviewNote: isSubmitTransition ? undefined : existing.reviewNote,
      reviewedAt: isSubmitTransition ? undefined : existing.reviewedAt,
      approvedBy: isSubmitTransition ? undefined : existing.approvedBy,
      updatedAt: now,
    },
    video,
  );

  const written = await repository.updateEpisodeIfUnchanged(updated, existing.updatedAt);

  if (!written) {
    throw conflict("The episode was changed by another editor. Reload it and try again.");
  }

  return updated;
}

/**
 * The owner's direct publish. An owner (or an administrator) publishes an episode once every
 * required field is present and the video link is resolved. When the author's account holds for
 * review, this is refused — their submission must clear the administrator review queue instead. The
 * transition is journalled to the immutable content-audit ledger.
 */
export async function publishEpisode(actor: EpisodeActor, id: string): Promise<Episode> {
  const repository = getEpisodeRepository();
  const existing = await repository.getEpisodeById(id);

  if (!existing) {
    throw notFound();
  }

  if (!canPublishEpisode(actor, existing)) {
    throw new EpisodeError(
      "You can only publish an episode you own.",
      "EPISODE_FORBIDDEN",
      403,
    );
  }

  if (!canPublishFromStatus(existing.status)) {
    throw conflict(
      existing.status === "removed"
        ? "A taken-down episode can never be republished."
        : "This episode is already published.",
    );
  }

  // The "hold for review" gate: an owner whose account holds must clear administrator review rather
  // than publish directly. A reviewer's own publish is never gated.
  if (!canReviewEpisodes(actor.claims) && (await repository.getPublishingPreference(actor.id))) {
    throw new EpisodeError(
      "This account's submissions require administrator review before publishing.",
      "EPISODE_FORBIDDEN",
      403,
    );
  }

  const now = new Date().toISOString();
  const updated: Episode = {
    ...existing,
    status: "published",
    approvedBy: actor.id,
    publishedAt: existing.publishedAt ?? now,
    // A published row requires a review stamp at the database (`episodes_published_editorial_check`);
    // for a self-publish the publish instant is that stamp.
    reviewedAt: now,
    updatedAt: now,
  };

  assertPublishInvariant(updated);

  const written = await repository.updateEpisodeIfUnchanged(
    updated,
    existing.updatedAt,
    episodeAuditRecord("episode.published", actor, updated),
  );

  if (!written) {
    throw conflict("The episode was changed elsewhere. Reload it and try again.");
  }

  return updated;
}

/**
 * Retract a published episode. The owner (or an administrator) may unpublish; the episode returns to
 * `draft` so it can be corrected and published again. Journalled to the audit ledger.
 */
export async function unpublishEpisode(actor: EpisodeActor, id: string): Promise<Episode> {
  const repository = getEpisodeRepository();
  const existing = await repository.getEpisodeById(id);

  if (!existing) {
    throw notFound();
  }

  if (!canUnpublishEpisode(actor, existing)) {
    throw new EpisodeError("You can only unpublish an episode you own.", "EPISODE_FORBIDDEN", 403);
  }

  if (existing.status !== "published") {
    throw conflict("Only a published episode can be unpublished.");
  }

  const now = new Date().toISOString();
  const updated: Episode = {
    ...existing,
    status: "draft",
    publishedAt: undefined,
    updatedAt: now,
  };

  const written = await repository.updateEpisodeIfUnchanged(
    updated,
    existing.updatedAt,
    episodeAuditRecord("episode.unpublished", actor, updated),
  );

  if (!written) {
    throw conflict("The episode was changed elsewhere. Reload it and try again.");
  }

  return updated;
}

/**
 * The staff takedown: an immediate, permanent removal for copyright, abuse, or any other policy
 * violation. Only `moderation` holds this power, the terminal `removed` state is never
 * republishable, and the reason is recorded in the audit ledger.
 */
export async function removeEpisode(
  actor: EpisodeActor,
  id: string,
  input: unknown,
): Promise<Episode> {
  if (!canRemoveEpisode(actor.claims)) {
    throw new EpisodeError(
      "You do not have permission to take an episode down.",
      "EPISODE_FORBIDDEN",
      403,
    );
  }

  const parsed = parseEpisodeSchema(removeEpisodeSchema, input);
  const repository = getEpisodeRepository();
  const existing = await repository.getEpisodeById(id);

  if (!existing) {
    throw notFound();
  }

  if (existing.status === "removed") {
    throw conflict("This episode has already been taken down.");
  }

  const now = new Date().toISOString();
  const updated: Episode = {
    ...existing,
    status: "removed",
    removedAt: now,
    removedBy: actor.id,
    removalReason: parsed.reason,
    updatedAt: now,
  };

  const written = await repository.updateEpisodeIfUnchanged(
    updated,
    existing.updatedAt,
    episodeAuditRecord("episode.removed", actor, updated, parsed.reason),
  );

  if (!written) {
    throw conflict("The episode was changed elsewhere. Reload it and try again.");
  }

  return updated;
}

/**
 * The creator's own trash (spec §5.4): a scholar takes their own episode out of circulation,
 * published or not, without a stated reason — the ~30-day window is the safety net, not a
 * justification. Only the author reaches this path: the scope check resolves every other principal's
 * identifier to `notFound()`, and a staff principal is refused by `assertCanPrepare` outright, so
 * neither can trash a scholar's episode.
 */
export async function trashEpisode(actor: EpisodeActor, id: string): Promise<Episode> {
  assertCanPrepare(actor);

  const repository = getEpisodeRepository();
  const existing = await repository.getEpisodeById(id);

  if (!existing || !isWithinEpisodeScope(resolveEpisodeScope(actor), existing)) {
    throw notFound();
  }

  if (existing.status === "removed") {
    throw conflict("This episode is already in the trash.");
  }

  const now = new Date().toISOString();
  const updated: Episode = {
    ...existing,
    status: "removed",
    removedAt: now,
    removedBy: actor.id,
    removalReason: undefined,
    updatedAt: now,
  };

  const written = await repository.updateEpisodeIfUnchanged(
    updated,
    existing.updatedAt,
    episodeAuditRecord("episode.removed", actor, updated),
  );

  if (!written) {
    throw conflict("The episode was changed elsewhere. Reload it and try again.");
  }

  return updated;
}

/**
 * Undoes a creator trash inside the window (spec §5.4). The episode returns to `draft`, never to
 * `published`, so a restore can never put an episode back in front of viewers without a fresh review
 * decision — `publishedAt` therefore stays cleared. A staff takedown is *not* restorable
 * (`resolveEpisodeRemovalKind`), which is what makes it the terminal state §5.1 promises.
 *
 * The restore is journalled as `episode.unpublished`: the audit vocabulary is closed in both
 * `audit-types.ts` and the SQL `CHECK`, and "left the public catalogue" is exactly what happened.
 */
export async function restoreEpisode(actor: EpisodeActor, id: string): Promise<Episode> {
  assertCanPrepare(actor);

  const repository = getEpisodeRepository();
  const existing = await repository.getEpisodeById(id);

  if (!existing || !isWithinEpisodeScope(resolveEpisodeScope(actor), existing)) {
    throw notFound();
  }

  if (existing.status !== "removed" || resolveEpisodeRemovalKind(existing) !== "author_trash") {
    throw conflict("Only an episode in your own trash can be restored.");
  }

  const now = new Date().toISOString();
  const updated: Episode = {
    ...existing,
    status: "draft",
    publishedAt: undefined,
    removedAt: undefined,
    removedBy: undefined,
    removalReason: undefined,
    updatedAt: now,
  };

  const written = await repository.updateEpisodeIfUnchanged(
    updated,
    existing.updatedAt,
    episodeAuditRecord("episode.unpublished", actor, updated),
  );

  if (!written) {
    throw conflict("The episode was changed elsewhere. Reload it and try again.");
  }

  return updated;
}

/**
 * The administrator review decision: claim (`under_review`), publish (`published`), or send back
 * (`changes_requested`). Publishing stamps the approval and enforces the publish invariant, and the
 * publish transition is journalled to the audit ledger.
 */
export async function reviewEpisode(
  actor: EpisodeActor,
  id: string,
  input: ReviewEpisodeInput,
): Promise<Episode> {
  assertCanReview(actor);

  const parsed = parseEpisodeSchema(reviewEpisodeSchema, input);
  const repository = getEpisodeRepository();
  const existing = await repository.getEpisodeById(id);

  if (!existing) {
    throw notFound();
  }

  if (!canReviewEpisode(existing.status)) {
    throw conflict("Only a submitted or under-review episode can be reviewed.");
  }

  if (parsed.updatedAt && parsed.updatedAt !== existing.updatedAt) {
    throw conflict("The episode was changed elsewhere. Reload it and try again.");
  }

  const now = new Date().toISOString();
  const isPublishing = parsed.status === "published";
  const updated: Episode = {
    ...existing,
    status: parsed.status,
    reviewNote: parsed.reviewNote || existing.reviewNote,
    reviewedAt: now,
    approvedBy: isPublishing ? actor.id : existing.approvedBy,
    publishedAt: isPublishing ? existing.publishedAt ?? now : existing.publishedAt,
    updatedAt: now,
  };

  assertPublishInvariant(updated);

  const written = await repository.updateEpisodeIfUnchanged(
    updated,
    existing.updatedAt,
    isPublishing ? episodeAuditRecord("episode.published", actor, updated) : undefined,
  );

  if (!written) {
    throw conflict("The episode was changed elsewhere. Reload it and try again.");
  }

  return updated;
}

/**
 * Reads an author's "hold for review" preference. An author reads their own; an administrator reads
 * any. An author with no recorded preference self-publishes (`holdForReview: false`).
 */
export async function getPublishingPreference(
  actor: EpisodeActor,
  authorId: string,
): Promise<PublishingPreference> {
  if (!canReviewEpisodes(actor.claims) && actor.id !== authorId) {
    throw new EpisodeError(
      "You can only read your own publishing preference.",
      "EPISODE_FORBIDDEN",
      403,
    );
  }

  const record = await getEpisodeRepository().getPublishingPreferenceRecord(authorId);

  return record ?? { authorId, holdForReview: false };
}

/**
 * Sets an author's "hold for review" preference. Administrators only; this is the control that
 * routes a specific scholar's submissions through manual review. The change is journalled.
 */
export async function setPublishingPreference(
  actor: EpisodeActor,
  authorId: string,
  input: unknown,
): Promise<PublishingPreference> {
  if (!canReviewEpisodes(actor.claims)) {
    throw new EpisodeError(
      "You do not have permission to change a publishing preference.",
      "EPISODE_FORBIDDEN",
      403,
    );
  }

  const parsed = parseEpisodeSchema(publishingPreferenceSchema, input);

  return getEpisodeRepository().setPublishingPreference(authorId, parsed.holdForReview, actor.id);
}
