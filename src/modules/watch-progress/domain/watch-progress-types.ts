import type { UserRole } from "@/src/modules/identity/domain/auth-types";

/**
 * A member's account-backed resume state for one episode. The `(userId, episodeId)` pair is its
 * identity, so a record carries no surrogate id. Completion is sticky: once `completedAt` is set a
 * later partial write never clears it.
 */
export type WatchProgressRecord = {
  userId: string;
  episodeId: string;
  positionSeconds: number;
  completedAt?: string;
  updatedAt: string;
};

/**
 * The acting member, passed into the watch-progress use cases as plain data. The module treats it as
 * an opaque actor; the app layer resolves it from the identity module.
 */
export type WatchProgressActor = {
  id: string;
  roles: UserRole[];
};

/** A telemetry sample the player writes as a title plays. */
export type RecordWatchProgressInput = {
  episodeId: string;
  positionSeconds: number;
  /** `true` when the playhead reached the completion threshold or the video ended. */
  completed?: boolean;
};

export type ListResumableOptions = {
  limit: number;
};

/** The clock granularity an analytics series is bucketed by. */
export type WatchBucketUnit = "day" | "week" | "month";

/**
 * One bucket in the engagement series: how many titles were progressed, and how many of those
 * reached completion, in the interval beginning at `bucket` (an ISO-8601 instant).
 */
export type WatchEngagementPoint = {
  bucket: string;
  records: number;
  completions: number;
};

/** The rollup the Analytics workspace renders for one range preset. */
export type WatchRangeSummary = {
  watchSeconds: number;
  totalRecords: number;
  completedRecords: number;
  activeUsers: number;
  series: WatchEngagementPoint[];
};

export type SummarizeWatchRangeOptions = {
  /** The inclusive lower bound of the window, as an ISO-8601 instant. */
  since: string;
  bucket: WatchBucketUnit;
  /**
   * Narrows the rollup to these episodes. Absent — the platform-wide rollup used by the admin
   * console; present — the creator-scoped rollup a scholar sees for the titles they published.
   * An empty array matches nothing.
   */
  episodeIds?: string[];
};

/** A weekly return-rate cohort: the members whose first watch fell in `weekStart`. */
export type WatchRetentionCohort = {
  weekStart: string;
  users: number;
  /** Whole-percent share of the cohort active again in weeks 1..4 of its life. */
  retention: [number, number, number, number];
};

export type ListRetentionCohortsOptions = {
  limit: number;
  /** Narrows the cohorts to these episodes; absent — every episode (platform-wide). */
  episodeIds?: string[];
};

export type MostWatchedEpisodeStat = {
  episodeId: string;
  uniqueViewers: number;
  completions: number;
  totalWatchSeconds: number;
};

export type ListMostWatchedOptions = {
  limit: number;
  /** Rolling lookback window in days (e.g. 30). */
  windowDays: number;
};

export type WatchProgressRepository = {
  /** The member's resume state for one episode, if any has been recorded. */
  getProgress(userId: string, episodeId: string): Promise<WatchProgressRecord | undefined>;
  /**
   * Upserts the record on `(userId, episodeId)`. Position and `updatedAt` always advance; completion
   * is set when `completedAt` is present and left untouched, once set, when it is not.
   */
  saveProgress(record: WatchProgressRecord): Promise<WatchProgressRecord>;
  /** The member's unfinished titles, most-recently-watched first — the continue-watching rail. */
  listResumable(userId: string, options: ListResumableOptions): Promise<WatchProgressRecord[]>;
  /** All of the member's watched titles (in-progress and completed), most-recently-watched first. */
  listHistory(userId: string, options: ListResumableOptions): Promise<WatchProgressRecord[]>;
  /**
   * Hard-deletes the member's rows for the given episodes, returning how many were removed. An empty
   * `episodeIds` is a zero no-op, and another member's rows are never touched.
   */
  removeProgressByEpisodeIds(userId: string, episodeIds: string[]): Promise<number>;
  /** Hard-deletes every row for one member, returning how many were removed. */
  clearProgress(userId: string): Promise<number>;
  /** Aggregate over every record updated at or after `since`, bucketed for the engagement chart. */
  summarizeRange(options: SummarizeWatchRangeOptions): Promise<WatchRangeSummary>;
  /** Weekly return-rate cohorts, newest first, derived from each member's first watch week. */
  listRetentionCohorts(options: ListRetentionCohortsOptions): Promise<WatchRetentionCohort[]>;
  /** Episodes ranked by real watch engagement (unique viewers → completions → watch seconds). */
  listMostWatched(options: ListMostWatchedOptions): Promise<MostWatchedEpisodeStat[]>;
};

export type WatchProgressStore = {
  progress: Map<string, WatchProgressRecord>;
};
