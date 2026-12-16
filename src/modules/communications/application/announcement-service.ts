import { randomUUID } from "node:crypto";

import { ZodError } from "zod";

import { canManageCommunications } from "@/src/modules/communications/domain/announcement-authorization";
import { DEFAULT_ANNOUNCEMENT_STATUS } from "@/src/modules/communications/domain/announcement-config";
import { CommunicationsError } from "@/src/modules/communications/domain/announcement-errors";
import {
  advanceAnnouncementSchema,
  createAnnouncementSchema,
  type AdvanceAnnouncementPayload,
  type CreateAnnouncementPayload,
} from "@/src/modules/communications/domain/announcement-schemas";
import type {
  AdvanceAnnouncementInput,
  Announcement,
  AnnouncementActor,
  CreateAnnouncementInput,
} from "@/src/modules/communications/domain/announcement-types";
import { getAnnouncementRepository } from "@/src/modules/communications/infrastructure/announcement-repository";

function parseAnnouncementSchema<T>(schema: { parse: (value: unknown) => T }, value: unknown): T {
  try {
    return schema.parse(value);
  } catch (error) {
    if (error instanceof ZodError) {
      const detail = error.issues[0]?.message || "Communications request failed validation.";
      throw new CommunicationsError(detail, "COMMUNICATIONS_VALIDATION_FAILED", 400);
    }

    throw error;
  }
}

/**
 * Announcement administration is administrator-only. The endpoints and pages still gate on the role,
 * but the service re-checks it so no use case can be reached without it (`broadcast-center-slice.md`
 * §7).
 */
function requireAnnouncementManager(actor: AnnouncementActor): void {
  if (!canManageCommunications(actor.claims)) {
    throw new CommunicationsError(
      "Only a communications operator can manage announcements.",
      "COMMUNICATIONS_FORBIDDEN",
      403,
    );
  }
}

/** Validates a compose payload, converting a schema failure into a 400 `COMMUNICATIONS_VALIDATION_FAILED`. */
export function parseCreateAnnouncementInput(input: unknown): CreateAnnouncementPayload {
  return parseAnnouncementSchema(createAnnouncementSchema, input);
}

/** Validates a transition payload, converting a schema failure into a 400 `COMMUNICATIONS_VALIDATION_FAILED`. */
export function parseAdvanceAnnouncementInput(input: unknown): AdvanceAnnouncementPayload {
  return parseAnnouncementSchema(advanceAnnouncementSchema, input);
}

/** Lists the announcements. Administrator-only. */
export async function listAnnouncements(actor: AnnouncementActor): Promise<Announcement[]> {
  requireAnnouncementManager(actor);

  return getAnnouncementRepository().listAnnouncements();
}

/**
 * Composes a new announcement. It is stamped with its creator, a fresh id, the `draft` status, and
 * the create/update time, then persisted. Composing delivers nothing — publication is the explicit
 * action that fans out (`broadcast-center-slice.md` §3, §6).
 */
export async function createAnnouncement(
  actor: AnnouncementActor,
  input: CreateAnnouncementInput,
): Promise<Announcement> {
  requireAnnouncementManager(actor);

  const parsed = parseCreateAnnouncementInput(input);
  const timestamp = new Date().toISOString();
  const announcement: Announcement = {
    id: randomUUID(),
    title: parsed.title,
    body: parsed.body,
    segment: parsed.segment,
    channel: parsed.channel,
    status: DEFAULT_ANNOUNCEMENT_STATUS,
    createdBy: actor.id,
    createdAt: timestamp,
    updatedAt: timestamp,
  };

  return getAnnouncementRepository().createAnnouncement(announcement);
}

/**
 * Sets an announcement's status (`draft → published`, or back). Administrator-only; an unknown
 * announcement id is a 404 rather than a silent no-op. The fan-out that a publish triggers is the
 * composition root's job — the returned record carries the segment that drives it
 * (`broadcast-center-slice.md` §6, §8).
 */
export async function setAnnouncementStatus(
  actor: AnnouncementActor,
  input: AdvanceAnnouncementInput,
): Promise<Announcement> {
  requireAnnouncementManager(actor);

  const parsed = parseAdvanceAnnouncementInput(input);
  const updated = await getAnnouncementRepository().updateAnnouncementStatus(
    parsed.id,
    parsed.status,
    new Date().toISOString(),
    parsed.status === "published"
      ? {
          type: "communications.announcement_published",
          payload: { announcementId: parsed.id, actorId: actor.id },
          dedupeKey: `announcement:${parsed.id}`,
        }
      : undefined,
  );

  if (!updated) {
    throw new CommunicationsError("That announcement does not exist.", "COMMUNICATIONS_NOT_FOUND", 404);
  }

  return updated;
}
