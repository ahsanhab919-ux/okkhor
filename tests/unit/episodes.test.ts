import { resetContentAuditStoreForTesting, getContentAuditStore } from "@/src/modules/audit/infrastructure/audit-store";
import {
  createEpisode,
  decodeEpisodeCursor,
  encodeEpisodeCursor,
  getPublishedEpisode,
  getPublishingPreference,
  listPublishedEpisodes,
  publishEpisode,
  removeEpisode,
  reviewEpisode,
  setPublishingPreference,
  unpublishEpisode,
  updateEpisode,
} from "@/src/modules/episodes/application/episode-service";
import { EpisodeError } from "@/src/modules/episodes/domain/episode-errors";
import type { Episode, EpisodeActor } from "@/src/modules/episodes/domain/episode-types";
import {
  getMemoryEpisodeRepository,
  resetEpisodeStoreForTesting,
} from "@/src/modules/episodes/infrastructure/episode-store";
import type { AccessClaims, MemberRole, UserRole } from "@/src/modules/identity/domain/auth-types";

function claimsFor(sub: string, roles: UserRole[], scopes: string[] = []): AccessClaims {
  const memberRoles = roles.filter((role) => role !== "admin" && role !== "super_admin") as MemberRole[];
  const staffTier = roles.includes("super_admin") ? "owner" : "admin";

  return roles.includes("admin") || roles.includes("super_admin")
    ? { sub, sessionId: `s-${sub}`, emailVerified: true, aud: "staff", staffTier, scopes, type: "access" }
    : { sub, sessionId: `s-${sub}`, emailVerified: true, aud: "member", roles: memberRoles, type: "access" };
}

const EDITOR: EpisodeActor = { id: "editor-1", roles: ["scholar"], claims: claimsFor("editor-1", ["scholar"]) };
const OTHER_EDITOR: EpisodeActor = { id: "editor-2", roles: ["scholar"], claims: claimsFor("editor-2", ["scholar"]) };
const ADMIN: EpisodeActor = {
  id: "admin-1",
  roles: ["admin"],
  claims: claimsFor("admin-1", ["admin"], ["content-review", "moderation", "audit-viewer"]),
};
const LEARNER: EpisodeActor = { id: "learner-1", roles: ["learner"], claims: claimsFor("learner-1", ["learner"]) };

function submitReadyEpisode(overrides: Partial<Episode> = {}): Episode {
  return {
    id: "ep-1",
    researchItemId: "paper-1",
    authorId: EDITOR.id,
    title: "Reading sediment cores",
    narrationLanguage: "en",
    videoAssetId: "asset-1",
    videoProvider: "url",
    videoReference: "https://cdn.example.test/episode-1.mp4",
    durationSeconds: 420,
    accessLevel: "free",
    status: "submitted",
    discipline: "oceanography",
    notesEn: "The cores record abrupt shifts in circulation.",
    notesBn: "কোরগুলো স্রোতের আকস্মিক পরিবর্তন ধরে রাখে।",
    editorialBrief: "Internal brief.",
    tags: [],
    captionTracks: [{ language: "en", providerReference: "https://cdn.example.test/episode-1.en.vtt" }],
    createdAt: "2026-11-01T00:00:00.000Z",
    updatedAt: "2026-11-01T00:00:00.000Z",
    ...overrides,
  };
}

async function saveEpisode(overrides: Partial<Episode> = {}): Promise<Episode> {
  const episode = submitReadyEpisode(overrides);
  await getMemoryEpisodeRepository().saveEpisode(episode);
  return episode;
}

describe("episode service", () => {
  beforeEach(() => {
    resetEpisodeStoreForTesting();
    resetContentAuditStoreForTesting();
  });

  it("round-trips a cursor through encode and decode", () => {
    const cursor = { publishedAt: "2026-01-01T00:00:00.000Z", id: "abc" };

    expect(decodeEpisodeCursor(encodeEpisodeCursor(cursor))).toEqual(cursor);
  });

  it("rejects a malformed cursor", () => {
    const noSeparator = Buffer.from("nopipe", "utf8").toString("base64url");

    expect(() => decodeEpisodeCursor(noSeparator)).toThrow(EpisodeError);
  });

  it("returns an encoded nextCursor for paged catalog reads", async () => {
    const repository = getMemoryEpisodeRepository();
    await repository.saveEpisode(
      submitReadyEpisode({ id: "a", status: "published", publishedAt: "2026-01-01T00:00:00.000Z" }),
    );
    await repository.saveEpisode(
      submitReadyEpisode({ id: "b", status: "published", publishedAt: "2026-02-01T00:00:00.000Z" }),
    );

    const page = await listPublishedEpisodes({ limit: 1 });

    expect(page.episodes.map((episode) => episode.id)).toEqual(["b"]);
    expect(decodeEpisodeCursor(String(page.nextCursor))).toEqual({
      publishedAt: "2026-02-01T00:00:00.000Z",
      id: "b",
    });
  });

  it("throws a not-found episode error for unknown published ids", async () => {
    await expect(getPublishedEpisode("missing")).rejects.toMatchObject({
      code: "EPISODE_NOT_FOUND",
      status: 404,
    });
  });

  it("forbids a learner from preparing an episode", async () => {
    await expect(
      createEpisode(LEARNER, { researchItemId: "paper-1", title: "T", narrationLanguage: "en" }),
    ).rejects.toMatchObject({ code: "EPISODE_FORBIDDEN", status: 403 });
  });

  it("creates a free draft for staff, defaulting to free access and a draft status", async () => {
    const episode = await createEpisode(EDITOR, {
      researchItemId: "paper-1",
      title: "Draft episode",
      narrationLanguage: "bn",
    });

    expect(episode).toMatchObject({
      researchItemId: "paper-1",
      title: "Draft episode",
      narrationLanguage: "bn",
      accessLevel: "free",
      status: "draft",
      tags: [],
      captionTracks: [],
    });
    expect(episode.publishedAt).toBeUndefined();
  });

  it("stamps the acting staff member as the draft owner on create", async () => {
    const episode = await createEpisode(EDITOR, {
      researchItemId: "paper-1",
      title: "Owned draft",
      narrationLanguage: "en",
    });

    expect(episode.authorId).toBe(EDITOR.id);
  });

  it("carries the public description and browse tags through create and update", async () => {
    const created = await createEpisode(EDITOR, {
      researchItemId: "paper-1",
      title: "Draft with metadata",
      narrationLanguage: "en",
      description: "A short public lede.",
      tags: ["climate", "oceans"],
    });

    expect(created.description).toBe("A short public lede.");
    expect(created.tags).toEqual(["climate", "oceans"]);

    const updated = await updateEpisode(EDITOR, created.id, {
      description: "A revised lede.",
      tags: ["climate"],
      updatedAt: created.updatedAt,
    });

    expect(updated.description).toBe("A revised lede.");
    expect(updated.tags).toEqual(["climate"]);
  });

  it("rejects a repeated tag with 400", async () => {
    await expect(
      createEpisode(EDITOR, {
        researchItemId: "paper-1",
        title: "Draft with bad tags",
        narrationLanguage: "en",
        tags: ["climate", "climate"],
      }),
    ).rejects.toMatchObject({ code: "EPISODE_VALIDATION_FAILED", status: 400 });
  });

  it("forbids a scholar from reviewing with 403", async () => {
    await saveEpisode();

    await expect(
      reviewEpisode(EDITOR, "ep-1", { status: "published", updatedAt: "2026-11-01T00:00:00.000Z" }),
    ).rejects.toMatchObject({ code: "EPISODE_FORBIDDEN", status: 403 });
  });

  it("refuses to publish an episode that is missing the playable video", async () => {
    await saveEpisode({ videoAssetId: undefined, videoReference: undefined, durationSeconds: undefined });

    await expect(
      reviewEpisode(ADMIN, "ep-1", { status: "published", updatedAt: "2026-11-01T00:00:00.000Z" }),
    ).rejects.toMatchObject({ code: "EPISODE_VALIDATION_FAILED", status: 400 });
  });

  it("refuses to publish an episode that is missing the editorial framing", async () => {
    await saveEpisode({ notesBn: undefined });

    await expect(
      reviewEpisode(ADMIN, "ep-1", { status: "published", updatedAt: "2026-11-01T00:00:00.000Z" }),
    ).rejects.toMatchObject({ code: "EPISODE_VALIDATION_FAILED", status: 400 });
  });

  it("refuses to publish a members-only episode delivered as a plain file URL", async () => {
    await saveEpisode({ accessLevel: "members_only" });

    await expect(
      reviewEpisode(ADMIN, "ep-1", { status: "published", updatedAt: "2026-11-01T00:00:00.000Z" }),
    ).rejects.toMatchObject({ code: "EPISODE_VALIDATION_FAILED", status: 400 });
  });

  it("refuses a members-only episode delivered through the uncapped Stream lane", async () => {
    await saveEpisode({
      accessLevel: "members_only",
      videoProvider: "stream",
      videoReference: "stream-uid-1",
    });

    await expect(
      reviewEpisode(ADMIN, "ep-1", { status: "published", updatedAt: "2026-11-01T00:00:00.000Z" }),
    ).rejects.toMatchObject({ code: "EPISODE_VALIDATION_FAILED", status: 400 });
  });

  it("publishes a members-only episode delivered through the gated HLS pipeline", async () => {
    await saveEpisode({
      accessLevel: "members_only",
      videoProvider: "hls",
      videoReference: "media/ep-1/hls/master.m3u8",
    });

    const published = await reviewEpisode(ADMIN, "ep-1", {
      status: "published",
      updatedAt: "2026-11-01T00:00:00.000Z",
    });

    expect(published.status).toBe("published");
    expect(published.accessLevel).toBe("members_only");
  });

  it("publishes a prepared episode, stamps the approval, and surfaces it in the catalog", async () => {
    await saveEpisode();

    const published = await reviewEpisode(ADMIN, "ep-1", {
      status: "published",
      updatedAt: "2026-11-01T00:00:00.000Z",
    });

    expect(published.status).toBe("published");
    expect(published.approvedBy).toBe(ADMIN.id);
    expect(published.publishedAt).toBeTruthy();
    expect(published.reviewedAt).toBeTruthy();

    const page = await listPublishedEpisodes({ limit: 10 });

    expect(page.episodes.map((episode) => episode.id)).toEqual(["ep-1"]);
    expect(page.episodes[0].videoReference).toBe("https://cdn.example.test/episode-1.mp4");
  });

  it("sends an episode back to the editor and blocks a second decision with 409", async () => {
    await saveEpisode();

    const sentBack = await reviewEpisode(ADMIN, "ep-1", {
      status: "changes_requested",
      reviewNote: "Add the Bangla notes.",
      updatedAt: "2026-11-01T00:00:00.000Z",
    });

    expect(sentBack.status).toBe("changes_requested");
    expect(sentBack.reviewNote).toBe("Add the Bangla notes.");

    await expect(
      reviewEpisode(ADMIN, "ep-1", { status: "published", updatedAt: sentBack.updatedAt }),
    ).rejects.toMatchObject({ code: "EPISODE_CONFLICT", status: 409 });
  });

  it("clears the previous review when the editor resubmits", async () => {
    await saveEpisode({
      status: "changes_requested",
      reviewNote: "Fix it",
      reviewedAt: "2026-11-02T00:00:00.000Z",
    });

    const resubmitted = await updateEpisode(EDITOR, "ep-1", {
      status: "submitted",
      updatedAt: "2026-11-01T00:00:00.000Z",
    });

    expect(resubmitted.status).toBe("submitted");
    expect(resubmitted.reviewNote).toBeUndefined();
    expect(resubmitted.reviewedAt).toBeUndefined();
  });

  it("rejects a stale edit with 409", async () => {
    await saveEpisode({ status: "draft", publishedAt: undefined });

    await updateEpisode(EDITOR, "ep-1", { title: "First edit", updatedAt: "2026-11-01T00:00:00.000Z" });

    await expect(
      updateEpisode(EDITOR, "ep-1", { title: "Stale edit", updatedAt: "2026-11-01T00:00:00.000Z" }),
    ).rejects.toMatchObject({ code: "EPISODE_CONFLICT", status: 409 });
  });

  it("freezes a published episode to the editor", async () => {
    await saveEpisode();
    const published = await reviewEpisode(ADMIN, "ep-1", {
      status: "published",
      updatedAt: "2026-11-01T00:00:00.000Z",
    });

    await expect(
      updateEpisode(EDITOR, "ep-1", { title: "Sneaky edit", updatedAt: published.updatedAt }),
    ).rejects.toMatchObject({ code: "EPISODE_CONFLICT", status: 409 });
  });

  it("rejects a scholar editing another scholar's draft with a not-found error", async () => {
    await saveEpisode({ status: "draft" });

    await expect(
      updateEpisode(OTHER_EDITOR, "ep-1", { title: "Hijacked", updatedAt: "2026-11-01T00:00:00.000Z" }),
    ).rejects.toMatchObject({ code: "EPISODE_NOT_FOUND", status: 404 });
  });

  it("lets the owning scholar edit their own draft", async () => {
    await saveEpisode({ status: "draft" });

    const updated = await updateEpisode(EDITOR, "ep-1", {
      title: "Owner edit",
      updatedAt: "2026-11-01T00:00:00.000Z",
    });

    expect(updated.title).toBe("Owner edit");
  });

  it("lets an admin edit another scholar's draft", async () => {
    await saveEpisode({ status: "draft" });

    const updated = await updateEpisode(ADMIN, "ep-1", {
      title: "Admin edit",
      updatedAt: "2026-11-01T00:00:00.000Z",
    });

    expect(updated.title).toBe("Admin edit");
  });

  describe("self-publishing", () => {
    it("lets an owner publish their own ready episode directly and journals it", async () => {
      await saveEpisode({ status: "submitted" });

      const published = await publishEpisode(EDITOR, "ep-1");

      expect(published.status).toBe("published");
      expect(published.approvedBy).toBe(EDITOR.id);
      expect(published.publishedAt).toBeTruthy();
      expect(published.reviewedAt).toBeTruthy();

      const entries = getContentAuditStore().events;
      expect(entries).toHaveLength(1);
      expect(entries[0]).toMatchObject({
        entityType: "episode",
        entityId: "ep-1",
        action: "episode.published",
        actorId: EDITOR.id,
      });
    });

    it("forbids a scholar from publishing another scholar's episode", async () => {
      await saveEpisode({ status: "submitted" });

      await expect(publishEpisode(OTHER_EDITOR, "ep-1")).rejects.toMatchObject({
        code: "EPISODE_FORBIDDEN",
        status: 403,
      });

      expect(getContentAuditStore().events).toHaveLength(0);
    });

    it("lets an administrator publish another scholar's episode", async () => {
      await saveEpisode({ status: "submitted" });

      const published = await publishEpisode(ADMIN, "ep-1");

      expect(published.status).toBe("published");
      expect(published.approvedBy).toBe(ADMIN.id);
    });

    it("routes a hold-for-review author through the administrator review queue", async () => {
      await getMemoryEpisodeRepository().setPublishingPreference(EDITOR.id, true, ADMIN.id);
      await saveEpisode({ status: "submitted" });

      await expect(publishEpisode(EDITOR, "ep-1")).rejects.toMatchObject({
        code: "EPISODE_FORBIDDEN",
        status: 403,
      });
    });

    it("defaults a hold-for-review preference to off (self-publish)", async () => {
      const preference = await getPublishingPreference(EDITOR, EDITOR.id);

      expect(preference.holdForReview).toBe(false);
    });

    it("refuses to publish an episode missing a required field", async () => {
      await saveEpisode({ status: "submitted", notesBn: undefined });

      await expect(publishEpisode(EDITOR, "ep-1")).rejects.toMatchObject({
        code: "EPISODE_VALIDATION_FAILED",
        status: 400,
      });
    });

    it("conflicts when publishing an already-published episode", async () => {
      await saveEpisode({ status: "published", publishedAt: "2026-11-01T00:00:00.000Z" });

      await expect(publishEpisode(EDITOR, "ep-1")).rejects.toMatchObject({
        code: "EPISODE_CONFLICT",
        status: 409,
      });
    });

    it("lets the owner unpublish their own published episode and journals it", async () => {
      await saveEpisode({ status: "published", publishedAt: "2026-11-01T00:00:00.000Z" });

      const draft = await unpublishEpisode(EDITOR, "ep-1");

      expect(draft.status).toBe("draft");
      expect(draft.publishedAt).toBeUndefined();

      const entries = getContentAuditStore().events;
      expect(entries).toHaveLength(1);
      expect(entries[0]).toMatchObject({
        entityType: "episode",
        entityId: "ep-1",
        action: "episode.unpublished",
        actorId: EDITOR.id,
      });
    });

    it("forbids a scholar from unpublishing another scholar's episode", async () => {
      await saveEpisode({ status: "published", publishedAt: "2026-11-01T00:00:00.000Z" });

      await expect(unpublishEpisode(OTHER_EDITOR, "ep-1")).rejects.toMatchObject({
        code: "EPISODE_FORBIDDEN",
        status: 403,
      });
    });

    it("conflicts when unpublishing an episode that is not published", async () => {
      await saveEpisode({ status: "draft", publishedAt: undefined });

      await expect(unpublishEpisode(EDITOR, "ep-1")).rejects.toMatchObject({
        code: "EPISODE_CONFLICT",
        status: 409,
      });
    });

    it("lets an administrator take down an episode with a stated reason and journals it", async () => {
      await saveEpisode({ status: "published", publishedAt: "2026-11-01T00:00:00.000Z" });

      const removed = await removeEpisode(ADMIN, "ep-1", { reason: "Copyright claim." });

      expect(removed.status).toBe("removed");
      expect(removed.removedBy).toBe(ADMIN.id);
      expect(removed.removalReason).toBe("Copyright claim.");
      expect(removed.removedAt).toBeTruthy();

      const entries = getContentAuditStore().events;
      expect(entries).toHaveLength(1);
      expect(entries[0]).toMatchObject({
        entityType: "episode",
        entityId: "ep-1",
        action: "episode.removed",
        actorId: ADMIN.id,
        reason: "Copyright claim.",
      });
    });

    it("forbids a scholar from taking down an episode", async () => {
      await saveEpisode({ status: "published", publishedAt: "2026-11-01T00:00:00.000Z" });

      await expect(removeEpisode(EDITOR, "ep-1", { reason: "Nope." })).rejects.toMatchObject({
        code: "EPISODE_FORBIDDEN",
        status: 403,
      });
    });

    it("requires a reason to take an episode down", async () => {
      await saveEpisode({ status: "published", publishedAt: "2026-11-01T00:00:00.000Z" });

      await expect(removeEpisode(ADMIN, "ep-1", { reason: "  " })).rejects.toMatchObject({
        code: "EPISODE_VALIDATION_FAILED",
        status: 400,
      });
    });

    it("conflicts when taking down an episode that is already removed", async () => {
      await saveEpisode({ status: "published", publishedAt: "2026-11-01T00:00:00.000Z" });
      await removeEpisode(ADMIN, "ep-1", { reason: "First takedown." });

      await expect(removeEpisode(ADMIN, "ep-1", { reason: "Again." })).rejects.toMatchObject({
        code: "EPISODE_CONFLICT",
        status: 409,
      });
    });

    it("never republishes a taken-down episode", async () => {
      await saveEpisode({ status: "published", publishedAt: "2026-11-01T00:00:00.000Z" });
      await removeEpisode(ADMIN, "ep-1", { reason: "Policy violation." });

      await expect(publishEpisode(ADMIN, "ep-1")).rejects.toMatchObject({
        code: "EPISODE_CONFLICT",
        status: 409,
      });
    });

    it("gates the audit ledger read to administrators", async () => {
      await saveEpisode({ status: "published", publishedAt: "2026-11-01T00:00:00.000Z" });
      await unpublishEpisode(EDITOR, "ep-1");

      const { listContentAudit } = await import("@/src/modules/audit/application/audit-service");

      await expect(listContentAudit(EDITOR)).rejects.toMatchObject({
        code: "AUDIT_FORBIDDEN",
        status: 403,
      });

      const adminView = await listContentAudit(ADMIN);
      expect(adminView.map((entry) => entry.action)).toEqual(["episode.unpublished"]);
    });
  });
});
