import type { ContentAuditRecord } from "@/src/modules/audit/domain/audit-types";
import type { AccessClaims, UserRole } from "@/src/modules/identity/domain/auth-types";

/**
 * The episode lifecycle. `draft` is authored (or `changes_requested` after a review), then
 * `submitted` when an author whose account holds for review sends it in, `under_review` while an
 * administrator works it, and `published` once live. `published` is the only state the public
 * catalog exposes. `removed` is the terminal administrator takedown — an episode in this state is
 * invisible everywhere and can never be republished. The set matches the `episodes.status` CHECK
 * constraint widened in `20261211141000_content_takedown_and_audit.sql`.
 */
export type EpisodeStatus =
  | "draft"
  | "submitted"
  | "under_review"
  | "changes_requested"
  | "published"
  | "removed";

/** Every lifecycle status in workflow order — the single source for iteration and validation. */
export const EPISODE_STATUSES: readonly EpisodeStatus[] = [
  "draft",
  "submitted",
  "under_review",
  "changes_requested",
  "published",
  "removed",
];

/** The statuses staff may set on an episode they prepare — save a draft or submit for review. */
export type AuthoringStatus = "draft" | "submitted";

/** The statuses an administrator may set on a submitted episode — claim it, publish it, or send it back. */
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
  /**
   * The staff member who owns the draft — the `episodes.author_id` attribution. An owner (or an
   * administrator) is required to modify the draft; an episode with no owner is editable by an
   * administrator only, since it cannot be attributed.
   */
  authorId?: string;
  title: string;
  /** A short public lede shown above the notes on the Watch title page; optional. */
  description?: string;
  narrationLanguage: NarrationLanguage;
  /**
   * The media asset (`media_assets.id`) the episode plays. This is the only video link a client may
   * set; the composition root verifies the asset belongs to this episode's owner before persisting
   * it. Required to publish.
   */
  videoAssetId?: string;
  /**
   * The playback provider key (`hls`); derived by the composition root from the linked asset, never
   * client-supplied. Required to publish.
   */
  videoProvider?: string;
  /**
   * The provider-side reference that resolves the video; derived by the composition root from the
   * linked asset's storage key, never client-supplied. Required to publish.
   */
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
  /** When the episode was removed — by its author, or by staff (spec §5.4). */
  removedAt?: string;
  /** Who removed it: the author (`author_trash`) or a staff member (`staff_takedown`). */
  removedBy?: string;
  /** The staff member's stated reason for a takedown; absent on a creator's own trash. */
  removalReason?: string;
  createdAt: string;
  updatedAt: string;
};

/**
 * The acting user, passed into episode use cases as plain data. `claims` is the authorization source
 * for every predicate in this module; `roles` is retained only so the actor remains assignable to
 * media's `MediaActor` at the composition root (`resolveEpisodeVideoOnWrite`).
 */
export type EpisodeActor = {
  id: string;
  roles: UserRole[];
  claims: AccessClaims;
};

/** The per-author publishing preference: `true` routes that author's submissions through review. */
export type PublishingPreference = {
  authorId: string;
  holdForReview: boolean;
  updatedBy?: string;
  updatedAt?: string;
};

/**
 * An ownership-checked video link, produced by the composition root from a media asset the episode's
 * owner uploaded. The episode module never derives this itself — it only stores the facts it is
 * handed — so a client can never supply a provider or a free-text reference.
 */
export type ResolvedEpisodeVideo = {
  videoAssetId: string;
  videoProvider: string;
  videoReference: string;
};

export type CreateEpisodeInput = {
  researchItemId: string;
  title: string;
  description?: string;
  narrationLanguage: NarrationLanguage;
  accessLevel?: AccessLevel;
  /** The owned media asset the episode plays; the client's only video link. */
  videoAssetId?: string;
  /** Server-derived from `videoAssetId` by the composition root; ignored when `videoAssetId` is unset. */
  videoProvider?: string;
  /** Server-derived from `videoAssetId` by the composition root; ignored when `videoAssetId` is unset. */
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
  /**
   * The ids of the episodes linked to one research item — the member-safe sibling of
   * `listEpisodesByResearchItemIds`, which is staff-gated and therefore unusable on a member route.
   * Returns **ids only** (no title, status, provider, reference, or author), so it discloses nothing
   * a published-surface reader could not already infer. `[]` for an item with no episodes.
   */
  listEpisodeIdsByResearchItemId(researchItemId: string): Promise<string[]>;
  /** Any episode regardless of status. The editorial path. */
  getEpisodeById(id: string): Promise<Episode | undefined>;
  /** A published episode only. The public detail path. */
  getPublishedEpisodeById(id: string): Promise<Episode | undefined>;
  /** Inserts or replaces an episode and its caption tracks. */
  saveEpisode(episode: Episode): Promise<void>;
  /**
   * Writes the episode only if the stored `updated_at` still equals `expectedUpdatedAt`.
   * Returns `false` when another writer changed the row first. When `audit` is set, that ledger
   * row is written in the same transaction as the episode, so the two commit or roll back together.
   */
  updateEpisodeIfUnchanged(
    episode: Episode,
    expectedUpdatedAt: string,
    audit?: ContentAuditRecord,
  ): Promise<boolean>;
  /**
   * Whether the author's account holds their submissions for review. Absent row means the default —
   * self-publish — so this returns `false` for any author with no preference recorded.
   */
  getPublishingPreference(authorId: string): Promise<boolean>;
  /** Sets (or clears) the per-author "hold for review" preference, recording who changed it. */
  setPublishingPreference(
    authorId: string,
    holdForReview: boolean,
    updatedBy: string,
  ): Promise<PublishingPreference>;
  /** The stored preference, or `undefined` when none has been recorded. */
  getPublishingPreferenceRecord(authorId: string): Promise<PublishingPreference | undefined>;
  /**
   * The author-removed episodes whose removal predates `cutoff` (an ISO instant) — the purge job's
   * worklist (spec §5.4). A staff takedown is never listed, however old: it is the permanent record.
   */
  listExpiredTrash(cutoff: string): Promise<Episode[]>;
  /**
   * Hard-deletes an episode. Unlike the content purge there is no referential guard to apply:
   * `episode_caption_tracks` and `watch_progress` cascade on delete and `playback_streams` nulls
   * out, so nothing blocks the row. Returns `false` when the episode was already gone.
   */
  purgeEpisode(id: string): Promise<boolean>;
};

export type EpisodeStore = {
  episodes: Map<string, Episode>;
  publishingPreferences: Map<string, PublishingPreference>;
};
