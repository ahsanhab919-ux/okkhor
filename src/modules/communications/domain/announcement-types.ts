import type { AccessClaims, UserRole } from "@/src/modules/identity/domain/auth-types";
import type { OutboxEventInput } from "@/src/modules/platform/domain/outbox-event";

/**
 * The audiences an announcement can be broadcast to, as a closed set
 * (`broadcast-center-slice.md` §4, §5). Only the two segments the platform can actually define are
 * offered — every member, and members holding the `scholar` role. The Stitch screen's
 * `premium` / `inactive 30+ days` segments have no backing model and are deliberately omitted
 * rather than simulated (`ADR-001`).
 */
export const ANNOUNCEMENT_SEGMENTS = ["all", "scholars"] as const;

export type AnnouncementSegment = (typeof ANNOUNCEMENT_SEGMENTS)[number];

/**
 * The delivery channels an announcement is composed for, as a closed set
 * (`broadcast-center-slice.md` §5). The announcement is always recorded in the recipient's in-app
 * inbox; the channel records the intent the composer chose.
 */
export const ANNOUNCEMENT_CHANNELS = ["in_app", "email"] as const;

export type AnnouncementChannel = (typeof ANNOUNCEMENT_CHANNELS)[number];

/**
 * An announcement's lifecycle (`broadcast-center-slice.md` §5). It is created `draft`; publishing it
 * flips it to `published` and fans out one notification per recipient, and reopening it flips it
 * back to `draft` (which delivers nothing).
 */
export const ANNOUNCEMENT_STATUSES = ["draft", "published"] as const;

export type AnnouncementStatus = (typeof ANNOUNCEMENT_STATUSES)[number];

/**
 * One announcement: a titled message composed for one target segment and one delivery channel,
 * tracked through the `draft → published` lifecycle. Its identity is a surrogate `id`; `createdBy`
 * records which administrator composed it (`broadcast-center-slice.md` §5).
 */
export type Announcement = {
  id: string;
  title: string;
  body: string;
  segment: AnnouncementSegment;
  channel: AnnouncementChannel;
  status: AnnouncementStatus;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
};

/**
 * The acting user, passed into communications use cases as plain data. `claims` is the authorization
 * source for every predicate in this module; `roles` is retained until Task 17 retires it.
 */
export type AnnouncementActor = {
  id: string;
  roles: UserRole[];
  claims: AccessClaims;
};

/** The compose payload as received. */
export type CreateAnnouncementInput = {
  title: string;
  body: string;
  segment: AnnouncementSegment;
  channel: AnnouncementChannel;
};

/** The transition payload as received, naming the announcement to advance. */
export type AdvanceAnnouncementInput = {
  id: string;
  status: AnnouncementStatus;
};

export type AnnouncementRepository = {
  /** Persists an announcement. Returns the stored record. */
  createAnnouncement(announcement: Announcement): Promise<Announcement>;
  /** Lists every announcement, newest first. */
  listAnnouncements(): Promise<Announcement[]>;
  /** Reads one announcement by id, or `undefined` when no such announcement exists. */
  getAnnouncementById(id: string): Promise<Announcement | undefined>;
  /**
   * Sets an announcement's status. Returns the stored record, or `undefined` when no such announcement
   * exists. When `event` is given it is appended to the transactional outbox **on the same
   * connection**, so the status change and the intent to notify its audience commit together
   * (`transactional-outbox-design.md` §5, §8).
   */
  updateAnnouncementStatus(
    id: string,
    status: AnnouncementStatus,
    updatedAt: string,
    event?: OutboxEventInput,
  ): Promise<Announcement | undefined>;
};

export type AnnouncementStore = {
  announcements: Announcement[];
};
