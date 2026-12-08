import type { UserRole } from "@/src/modules/identity/domain/auth-types";

/**
 * The episode lifecycle, mirroring the research-item lifecycle: staff prepare a `draft` (or an
 * episode sent back with `changes_requested`), submit it (`submitted`), a publisher picks it up
 * (`under_review`) and either publishes it (`published`) or requests changes. `published` is the
 * only state the public catalog exposes. The set matches the `episodes.status` CHECK constraint in
 * `20261130153259_phase_one_database_baseline.cjs`.
 */
export type EpisodeStatus = "draft" | "submitted" | "under_review" | "changes_requested" | "published";

/** Every lifecycle status in workflow order — the single source for iteration and validation. */
export const EPISODE_STATUSES: readonly EpisodeStatus[] = [
  "draft",
  "submitted",
  "under_review",
  "changes_requested",
  "published",
];

/** The statuses staff may set on an episode they prepare — save a draft or submit for review. */
export type AuthoringStatus = "draft" | "submitted";

/** The statuses a publisher may set on a submitted episode — claim it, publish it, or send it back. */
export type ReviewStatus = "under_review" | "published" | "changes_requested";

/** The language an episode's narration is in. The launch requirement is a declared video language. */
export type NarrationLanguage = "bn" | "en";

export const NARRATION_LANGUAGES: readonly NarrationLanguage[] = ["bn", "en"];

/** `free` plays for anyone, including a signed-out visitor; `members_only` requires active access. */
export type AccessLevel = "free" | "members_only";

export const ACCESS_LEVELS: readonly AccessLevel[] = ["free", "members_only"];

/** A caption language — the same two languages as narration. */
export type CaptionLanguage = "bn" | "en";

/**
 * One caption track. Exactly one of `assetId` (an uploaded caption asset) or `providerReference`
 * (a caption URL the playback provider serves) is set, mirroring the `episode_caption_tracks`
 * CHECK constraint.
 */
export type EpisodeCaptionTrack = {
  language: CaptionLanguage;
  assetId?: string;
  providerReference?: string;
};

/**
 * A paper-backed episode: the playable video, its editorial framing, and the source research item
 * it explains. Paper citation details (DOI, authors, venue, year) live on the linked research item,
 * not here — the episode carries only the video and the editorial copy.
 */
export type Episode = {
  id: string;
  /** The linked research item (`content_items.id`) whose paper this episode explains. */
  researchItemId: string;
  title: string;
  /** A short public lede shown above the notes on the Watch title page; optional. */
  description?: string;
  narrationLanguage: NarrationLanguage;
  /** The playback provider key (e.g. `mux`, `cloudflare_stream`); required to publish. */
  videoProvider?: string;
  /** The provider-side reference that resolves the video; required to publish. */
  videoReference?: string;
  /** Required to publish. */
  durationSeconds?: number;
  accessLevel: AccessLevel;
  status: EpisodeStatus;
  /** The subject area the episode is browsed under; required to publish. */
  discipline?: string;
  /** English research notes; required to publish. */
  notesEn?: string;
  /** Bangla research notes; required to publish. */
  notesBn?: string;
  /** The staff-facing editorial brief (findings, why it matters, what remains uncertain). */
  editorialBrief?: string;
  /** The cover image asset; optional. */
  coverAssetId?: string;
  /** Browse keywords the catalog can surface; may be empty. */
  tags: string[];
  captionTracks: EpisodeCaptionTrack[];
  /** The publisher who approved the episode; required to publish. */
  approvedBy?: string;
  publishedAt?: string;
  /** When the latest review decision was recorded; required to publish. */
  reviewedAt?: string;
  /** The reviewer's note on the latest decision; moderator-authored, never public. */
  reviewNote?: string;
  createdAt: string;
  updatedAt: string;
};

/**
 * The acting user, passed into the episode use cases as plain data. `canPublish` is resolved by the
 * composition root from the `episode_publishers` table — the explicit publishing permission the
 * PRD requires — so authorization stays a pure function of the actor.
 */
export type EpisodeActor = {
  id: string;
  roles: UserRole[];
  canPublish: boolean;
};

export type CreateEpisodeInput = {
  researchItemId: string;
  title: string;
  description?: string;
  narrationLanguage: NarrationLanguage;
  accessLevel?: AccessLevel;
  videoProvider?: string;
  videoReference?: string;
  durationSeconds?: number;
  discipline?: string;
  notesEn?: string;
  notesBn?: string;
  editorialBrief?: string;
  coverAssetId?: string;
  tags?: string[];
  captionTracks?: EpisodeCaptionTrack[];
  status?: AuthoringStatus;
};

export type UpdateEpisodeInput = Partial<CreateEpisodeInput> & {
  /** The value the client last read; used for the optimistic-concurrency check. */
  updatedAt?: string;
};

/** A publisher's review action on a submitted episode. */
export type ReviewEpisodeInput = {
  status: ReviewStatus;
  reviewNote?: string;
  updatedAt?: string;
};

/**
 * Keyset cursor for the published catalog. Ordering is `publishedAt` descending, then `id`
 * descending, so a cursor is the position of the last episode already returned.
 */
export type EpisodeCursor = {
  publishedAt: string;
  id: string;
};

export type ListPublishedEpisodesOptions = {
  limit: number;
  cursor?: EpisodeCursor;
};

export type ListPublishedEpisodesResult = {
  episodes: Episode[];
  nextCursor?: EpisodeCursor;
};

export type EpisodeRepository = {
  listPublishedEpisodes(options: ListPublishedEpisodesOptions): Promise<ListPublishedEpisodesResult>;
  /** Every episode regardless of status, newest-edited first. The editorial workspace read. */
  listEpisodes(): Promise<Episode[]>;
  /**
   * Episodes whose linked research item is one of `researchItemIds`, newest-published first. Lets a
   * scholar's Analytics resolve the episodes for the titles they published. An empty array matches
   * nothing.
   */
  listEpisodesByResearchItemIds(researchItemIds: string[]): Promise<Episode[]>;
  /** Any episode regardless of status. The editorial path. */
  getEpisodeById(id: string): Promise<Episode | undefined>;
  /** A published episode only. The public detail path. */
  getPublishedEpisodeById(id: string): Promise<Episode | undefined>;
  /** Inserts or replaces an episode and its caption tracks. */
  saveEpisode(episode: Episode): Promise<void>;
  /**
   * Writes the episode only if the stored `updated_at` still equals `expectedUpdatedAt`.
   * Returns `false` when another writer changed the row first.
   */
  updateEpisodeIfUnchanged(episode: Episode, expectedUpdatedAt: string): Promise<boolean>;
  /** Whether the user holds an explicit grant in `episode_publishers`. */
  isPublisher(userId: string): Promise<boolean>;
  /** Grants explicit publishing permission, recording who granted it. */
  grantPublisher(userId: string, grantedBy: string): Promise<void>;
};

export type EpisodeStore = {
  episodes: Map<string, Episode>;
  publishers: Map<string, { grantedBy: string; grantedAt: string }>;
};
