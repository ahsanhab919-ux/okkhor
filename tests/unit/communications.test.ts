import { beforeEach, describe, expect, it } from "vitest";

import {
  createAnnouncement,
  listAnnouncements,
  parseAdvanceAnnouncementInput,
  parseCreateAnnouncementInput,
  setAnnouncementStatus,
} from "@/src/modules/communications/application/announcement-service";
import { CommunicationsError } from "@/src/modules/communications/domain/announcement-errors";
import type { AnnouncementActor } from "@/src/modules/communications/domain/announcement-types";
import {
  getAnnouncementStore,
  getMemoryAnnouncementRepository,
  resetAnnouncementStoreForTesting,
} from "@/src/modules/communications/infrastructure/announcement-store";
import type { AccessClaims, MemberRole, StaffTier } from "@/src/modules/identity/domain/auth-types";
import type { StaffScope } from "@/src/modules/identity/domain/staff-scopes";

function memberClaims(sub: string, roles: MemberRole[]): AccessClaims {
  return { sub, sessionId: `s-${sub}`, emailVerified: true, aud: "member", roles, type: "access" };
}

function staffClaims(sub: string, staffTier: StaffTier, scopes: StaffScope[]): AccessClaims {
  return { sub, sessionId: `s-${sub}`, emailVerified: true, aud: "staff", staffTier, scopes, type: "access" };
}

const admin: AnnouncementActor = {
  id: "u-admin",
  roles: [],
  claims: staffClaims("u-admin", "admin", ["communications"]),
};
const member: AnnouncementActor = {
  id: "u-member",
  roles: ["learner"],
  claims: memberClaims("u-member", ["learner"]),
};

describe("communications domain rules", () => {
  it("requires a non-empty title and message", () => {
    expect(() => parseCreateAnnouncementInput({ title: "", body: "Body", segment: "all", channel: "in_app" })).toThrow();
    expect(() => parseCreateAnnouncementInput({ title: "Title", body: "  ", segment: "all", channel: "in_app" })).toThrow();
  });

  it("accepts only the two known segments", () => {
    expect(parseCreateAnnouncementInput({ title: "T", body: "B", segment: "scholars", channel: "email" }).segment).toBe("scholars");
    expect(() => parseCreateAnnouncementInput({ title: "T", body: "B", segment: "premium", channel: "in_app" })).toThrow();
  });

  it("accepts only the two known channels", () => {
    expect(parseCreateAnnouncementInput({ title: "T", body: "B", segment: "all", channel: "email" }).channel).toBe("email");
    expect(() => parseCreateAnnouncementInput({ title: "T", body: "B", segment: "all", channel: "sms" })).toThrow();
  });

  it("accepts only draft or published as a status", () => {
    expect(parseAdvanceAnnouncementInput({ id: "a-1", status: "published" }).status).toBe("published");
    expect(() => parseAdvanceAnnouncementInput({ id: "a-1", status: "scheduled" })).toThrow();
  });

  it("surfaces a schema failure as a 400 COMMUNICATIONS_VALIDATION_FAILED", () => {
    try {
      parseCreateAnnouncementInput({ title: "", body: "B", segment: "all", channel: "in_app" });
      throw new Error("expected a validation failure");
    } catch (error) {
      expect(error).toBeInstanceOf(CommunicationsError);
      expect((error as CommunicationsError).code).toBe("COMMUNICATIONS_VALIDATION_FAILED");
      expect((error as CommunicationsError).status).toBe(400);
    }
  });
});

describe("communications service", () => {
  beforeEach(() => {
    resetAnnouncementStoreForTesting();
  });

  it("stamps a new announcement with its creator, a fresh id, the draft status, and the create time", async () => {
    const announcement = await createAnnouncement(admin, {
      title: "December schedule",
      body: "Journal club moves to Thursday.",
      segment: "all",
      channel: "in_app",
    });

    expect(announcement.id).toHaveLength(36);
    expect(announcement.createdBy).toBe("u-admin");
    expect(announcement.status).toBe("draft");
    expect(announcement.segment).toBe("all");
    expect(announcement.channel).toBe("in_app");
    expect(announcement.createdAt).toBe(announcement.updatedAt);
    expect(getAnnouncementStore().announcements).toHaveLength(1);
  });

  it("refuses announcement management by a non-administrator and stores nothing", async () => {
    await expect(
      createAnnouncement(member, { title: "T", body: "B", segment: "all", channel: "in_app" }),
    ).rejects.toMatchObject({ code: "COMMUNICATIONS_FORBIDDEN", status: 403 });
    await expect(listAnnouncements(member)).rejects.toMatchObject({ code: "COMMUNICATIONS_FORBIDDEN" });

    expect(getAnnouncementStore().announcements).toHaveLength(0);
  });

  it("rejects an empty message with 400 and stores nothing", async () => {
    await expect(
      createAnnouncement(admin, { title: "T", body: "", segment: "all", channel: "in_app" }),
    ).rejects.toMatchObject({ code: "COMMUNICATIONS_VALIDATION_FAILED", status: 400 });

    expect(getAnnouncementStore().announcements).toHaveLength(0);
  });

  it("publishes a draft and reopens it back to draft", async () => {
    const announcement = await createAnnouncement(admin, {
      title: "December schedule",
      body: "Journal club moves to Thursday.",
      segment: "all",
      channel: "in_app",
    });
    const published = await setAnnouncementStatus(admin, { id: announcement.id, status: "published" });

    expect(published.status).toBe("published");
    expect(published.updatedAt >= announcement.createdAt).toBe(true);

    const reopened = await setAnnouncementStatus(admin, { id: announcement.id, status: "draft" });

    expect(reopened.status).toBe("draft");
    expect(getAnnouncementStore().announcements[0]?.status).toBe("draft");
  });

  it("lists the created announcements", async () => {
    await createAnnouncement(admin, { title: "A", body: "B", segment: "all", channel: "in_app" });
    await createAnnouncement(admin, { title: "B", body: "B", segment: "scholars", channel: "email" });

    expect(await listAnnouncements(admin)).toHaveLength(2);
  });

  it("fails a status change for an unknown announcement with 404", async () => {
    await expect(setAnnouncementStatus(admin, { id: "missing", status: "published" })).rejects.toMatchObject({
      code: "COMMUNICATIONS_NOT_FOUND",
      status: 404,
    });
  });
});

describe("communications memory repository", () => {
  beforeEach(() => {
    resetAnnouncementStoreForTesting();
  });

  it("persists an announcement, reads it back, and reports an unknown status change", async () => {
    const repository = getMemoryAnnouncementRepository();
    const announcement = {
      id: "a-1",
      title: "December schedule",
      body: "Journal club moves to Thursday.",
      segment: "all" as const,
      channel: "in_app" as const,
      status: "draft" as const,
      createdBy: "u-admin",
      createdAt: "2026-11-29T00:00:00.000Z",
      updatedAt: "2026-11-29T00:00:00.000Z",
    };

    await repository.createAnnouncement(announcement);

    expect(await repository.listAnnouncements()).toEqual([announcement]);
    await expect(
      repository.updateAnnouncementStatus("missing", "published", "2026-11-29T00:00:00.000Z"),
    ).resolves.toBeUndefined();
  });
});
