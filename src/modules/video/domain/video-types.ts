import type { AccessClaims, UserRole } from "@/src/modules/identity/domain/auth-types";

/**
 * The narration languages the studio's productions are made in, as a closed set
 * (`video-studio-slice.md` §5). The compose schema accepts only these, so a stored production is
 * always a supported shape.
 */
export const VIDEO_LANGUAGES = ["bn", "en"] as const;

export type VideoLanguage = (typeof VIDEO_LANGUAGES)[number];

/**
 * The distribution formats a production is delivered in, as a closed set
 * (`video-studio-slice.md` §5). The compose schema accepts only these.
 */
export const VIDEO_FORMATS = ["landscape", "portrait", "square"] as const;

export type VideoFormat = (typeof VIDEO_FORMATS)[number];

/**
 * A production's lifecycle: a three-stage progression (`video-studio-slice.md` §5). A production is
 * created `queued`, then an administrator moves it to `in_production` and on to `published` (or
 * reopens it back to `queued`); every stage is an explicit human action.
 */
export const VIDEO_STATUSES = ["queued", "in_production", "published"] as const;

export type VideoStatus = (typeof VIDEO_STATUSES)[number];

/**
 * One video production: a titled episode planned in one narration language and one distribution
 * format, tracked through the production stages. Its identity is a surrogate `id`; `createdBy`
 * records which administrator composed it (`video-studio-slice.md` §5).
 */
export type VideoProduction = {
  id: string;
  title: string;
  language: VideoLanguage;
  format: VideoFormat;
  status: VideoStatus;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
};

/**
 * The acting user, passed into video use cases as plain data. `claims` is the authorization
 * source for every predicate in this module; `roles` is retained until Task 17 retires it.
 */
export type VideoActor = {
  id: string;
  roles: UserRole[];
  claims: AccessClaims;
};

/** The compose payload as received. */
export type CreateProductionInput = {
  title: string;
  language: VideoLanguage;
  format: VideoFormat;
};

/** The transition payload as received, naming the production to advance. */
export type AdvanceProductionInput = {
  id: string;
  status: VideoStatus;
};

/** A production status with how many productions hold it (audit D7). */
export type VideoStatusCount = {
  status: VideoStatus;
  count: number;
};

export type VideoRepository = {
  /** Persists a production. Returns the stored record. */
  createProduction(production: VideoProduction): Promise<VideoProduction>;
  /** Lists every production, newest first. */
  listProductions(): Promise<VideoProduction[]>;
  /**
   * How many productions hold each status — a `COUNT(*) … GROUP BY status`. The studio tallies its
   * in-production/published figures from this rather than counting the (bounded) list in memory
   * (audit D7).
   */
  countProductionsByStatus(): Promise<VideoStatusCount[]>;
  /** Advances a production's status. Returns the stored record, or `undefined` when no such production exists. */
  updateProductionStatus(id: string, status: VideoStatus, updatedAt: string): Promise<VideoProduction | undefined>;
};

export type VideoStore = {
  productions: VideoProduction[];
};
