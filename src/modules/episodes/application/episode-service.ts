import { randomUUID } from "node:crypto";

import { ZodError } from "zod";

import {
  resolvePlaybackAccess,
  type PlaybackAccessDecision,
  type ViewerAccess,
} from "@/src/modules/episodes/application/playback-access";
import { canApproveEpisodes, canPrepareEpisodes } from "@/src/modules/episodes/domain/episode-authorization";
import { EpisodeError } from "@/src/modules/episodes/domain/episode-errors";
import {
  createEpisodeSchema,
  grantPublishingPermissionSchema,
  reviewEpisodeSchema,
  updateEpisodeSchema,
} from "@/src/modules/episodes/domain/episode-schemas";
import { canEditEpisode, canReviewEpisode } from "@/src/modules/episodes/domain/episode-state";
import {
  EPISODE_STATUSES,
  type CreateEpisodeInput,
  type Episode,
  type EpisodeActor,
  type EpisodeCursor,
  type EpisodeStatus,
  type ReviewEpisodeInput,
  type UpdateEpisodeInput,
} from "@/src/modules/episodes/domain/episode-types";
import { getEpisodeRepository } from "@/src/modules/episodes/infrastructure/episode-repository";

export const DEFAULT_EPISODE_PAGE_SIZE = 20;
export const MAX_EPISODE_PAGE_SIZE = 50;

/**
 * The providers that deliver gated media: a `members_only` episode must be served through one of
 * these brokered lanes (hybrid spec D3), never a directly-fetchable file URL. A plain `url`
 * reference is embedded in the served page and can be fetched by anyone who knows it, so it must
 * never back a paid title. `"hls"` is the R2 self-hosted lane; `"stream"` is the Cloudflare Stream
 * lane. Mirrors `HLS_VIDEO_PROVIDER` (`src/modules/media/application/hls-playlist.ts`) and
 * `STREAM_VIDEO_PROVIDER` (`src/modules/media/application/stream-token.ts`) without importing media
 * code into this module.
 */
const GATED_VIDEO_PROVIDERS: readonly string[] = ["hls", "stream"];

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
  if (!canPrepareEpisodes(actor.roles)) {
    throw new EpisodeError("You do not have permission to prepare episodes.", "EPISODE_FORBIDDEN", 403);
  }
}

function assertCanApprove(actor: EpisodeActor) {
  if (!canApproveEpisodes(actor)) {
    throw new EpisodeError(
      "Publishing an episode requires explicit publishing permission.",
      "EPISODE_FORBIDDEN",
      403,
    );
  }
}

/**
 * The publish invariant: a published episode must carry a playable video (provider, reference, and
 * duration), and the editorial framing (discipline and both research-note languages), plus the
 * approval stamps. This mirrors the two database CHECK constraints — `episodes_status_check` in the
 * baseline and `episodes_published_editorial_check` in the complete migration — so a bad direct
 * caller fails here with a readable message rather than at the database. It additionally enforces
 * gated delivery (`GATED_VIDEO_PROVIDERS`): a `members_only` episode must not carry a directly
 * fetchable file URL.
 */
function assertPublishableEpisode(episode: Episode) {
  if (episode.status !== "published") {
    return;
  }

  const missing: string[] = [];

  if (!episode.videoProvider) missing.push("video provider");
  if (!episode.videoReference) missing.push("video reference");
  if (episode.durationSeconds === undefined) missing.push("duration");
  if (!episode.discipline) missing.push("discipline");
  if (!episode.notesEn) missing.push("English notes");
  if (!episode.notesBn) missing.push("Bangla notes");
  if (!episode.approvedBy) missing.push("approver");
  if (!episode.publishedAt) missing.push("publish time");
  if (!episode.reviewedAt) missing.push("review time");

  if (missing.length > 0) {
    throw new EpisodeError(
      `An episode cannot be published without: ${missing.join(", ")}.`,
      "EPISODE_VALIDATION_FAILED",
      400,
    );
  }

  // Gated delivery: a paid title must go through a brokered lane, so its asset is never a
  // directly-fetchable URL. Without this, a `members_only` + `url` episode leaks its file to anyone.
  if (episode.accessLevel === "members_only" && !GATED_VIDEO_PROVIDERS.includes(episode.videoProvider as string)) {
    throw new EpisodeError(
      `A members-only episode must be delivered through a gated video pipeline (${GATED_VIDEO_PROVIDERS.join(", ")}), not a directly-fetchable file URL.`,
      "EPISODE_VALIDATION_FAILED",
      400,
    );
  }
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
      : { ...projected, videoProvider: undefined, videoReference: undefined },
    playback,
  };
}

/** The editorial workspace list: every episode regardless of status, newest-edited first. */
export async function listEpisodes(actor: EpisodeActor): Promise<Episode[]> {
  if (!canPrepareEpisodes(actor.roles) && !canApproveEpisodes(actor)) {
    throw new EpisodeError("You do not have permission to view the episode workspace.", "EPISODE_FORBIDDEN", 403);
  }

  return getEpisodeRepository().listEpisodes();
}

/**
 * The episodes linked to a set of research items — the creator-scoped read a scholar's Analytics
 * uses to resolve the episodes for the titles they published. Staff only; an empty input matches
 * nothing.
 */
export async function listEpisodesByResearchItemIds(
  actor: EpisodeActor,
  researchItemIds: string[],
): Promise<Episode[]> {
  if (!canPrepareEpisodes(actor.roles) && !canApproveEpisodes(actor)) {
    throw new EpisodeError("You do not have permission to view the episode workspace.", "EPISODE_FORBIDDEN", 403);
  }

  return getEpisodeRepository().listEpisodesByResearchItemIds(researchItemIds);
}

/**
 * The review queue: every episode regardless of status, newest-edited first, optionally narrowed to
 * a single status. Publishers only.
 */
export async function listEpisodesForReview(actor: EpisodeActor, status?: string): Promise<Episode[]> {
  assertCanApprove(actor);

  if (status && !EPISODE_STATUSES.includes(status as EpisodeStatus)) {
    throw new EpisodeError("Unknown episode status filter.", "EPISODE_VALIDATION_FAILED", 400);
  }

  const episodes = await getEpisodeRepository().listEpisodes();

  return status ? episodes.filter((episode) => episode.status === status) : episodes;
}

/** One episode for review, regardless of status. Publishers only. */
export async function getEpisodeForReview(actor: EpisodeActor, id: string): Promise<Episode> {
  assertCanApprove(actor);

  const episode = await getEpisodeRepository().getEpisodeById(id);

  if (!episode) {
    throw notFound();
  }

  return episode;
}

export async function createEpisode(actor: EpisodeActor, input: CreateEpisodeInput): Promise<Episode> {
  assertCanPrepare(actor);

  const parsed = parseEpisodeSchema(createEpisodeSchema, input);
  const now = new Date().toISOString();
  const episode: Episode = {
    id: randomUUID(),
    researchItemId: parsed.researchItemId,
    title: parsed.title,
    description: parsed.description,
    narrationLanguage: parsed.narrationLanguage,
    accessLevel: parsed.accessLevel,
    videoProvider: parsed.videoProvider,
    videoReference: parsed.videoReference,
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
    createdAt: now,
    updatedAt: now,
  };

  await getEpisodeRepository().saveEpisode(episode);

  return episode;
}

/**
 * A staff edit of a draft (or an episode sent back for changes). Publishing is a separate
 * publisher action (`reviewEpisode`); the payload may only move the status to `draft` or
 * `submitted`. Submitting clears the previous review so a resubmission reads as fresh.
 */
export async function updateEpisode(
  actor: EpisodeActor,
  id: string,
  input: UpdateEpisodeInput,
): Promise<Episode> {
  assertCanPrepare(actor);

  const parsed = parseEpisodeSchema(updateEpisodeSchema, input);
  const repository = getEpisodeRepository();
  const existing = await repository.getEpisodeById(id);

  if (!existing) {
    throw notFound();
  }

  if (!canEditEpisode(existing.status)) {
    throw conflict("An episode that is in review or published cannot be edited.");
  }

  if (parsed.updatedAt && parsed.updatedAt !== existing.updatedAt) {
    throw conflict("The episode was changed by another editor. Reload it and try again.");
  }

  const now = new Date().toISOString();
  const nextStatus = parsed.status ?? existing.status;
  const isSubmitTransition = nextStatus === "submitted";
  const updated: Episode = {
    ...existing,
    researchItemId: parsed.researchItemId ?? existing.researchItemId,
    title: parsed.title ?? existing.title,
    description: parsed.description ?? existing.description,
    narrationLanguage: parsed.narrationLanguage ?? existing.narrationLanguage,
    accessLevel: parsed.accessLevel ?? existing.accessLevel,
    videoProvider: parsed.videoProvider ?? existing.videoProvider,
    videoReference: parsed.videoReference ?? existing.videoReference,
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
  };

  const written = await repository.updateEpisodeIfUnchanged(updated, existing.updatedAt);

  if (!written) {
    throw conflict("The episode was changed by another editor. Reload it and try again.");
  }

  return updated;
}

/**
 * The publisher review decision: claim (`under_review`), publish (`published`), or send back
 * (`changes_requested`). Publishing stamps `approvedBy`, `publishedAt`, and `reviewedAt`, and
 * enforces the publish invariant.
 */
export async function reviewEpisode(
  actor: EpisodeActor,
  id: string,
  input: ReviewEpisodeInput,
): Promise<Episode> {
  assertCanApprove(actor);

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

  assertPublishableEpisode(updated);

  const written = await repository.updateEpisodeIfUnchanged(updated, existing.updatedAt);

  if (!written) {
    throw conflict("The episode was changed elsewhere. Reload it and try again.");
  }

  return updated;
}

/**
 * Grants explicit publishing permission to a user, recording who granted it. Only an `admin` may
 * grant — this is how the platform owner bootstraps the first publisher. The raw body is validated
 * here, uniformly with the other episode routes (SP4 §6.6, L8).
 */
export async function grantPublishingPermission(
  actor: EpisodeActor,
  input: unknown,
): Promise<void> {
  const parsed = parseEpisodeSchema(grantPublishingPermissionSchema, input);

  if (!actor.roles.includes("admin")) {
    throw new EpisodeError(
      "Only an administrator can grant publishing permission.",
      "EPISODE_FORBIDDEN",
      403,
    );
  }

  await getEpisodeRepository().grantPublisher(parsed.userId, actor.id);
}
