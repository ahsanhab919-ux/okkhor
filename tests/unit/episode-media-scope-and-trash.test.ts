// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";

import {
  EPISODE_TRASH_PURGE_TICK_MS,
  runEpisodeTrashPurge,
} from "@/app/scheduler/episode-trash-purge-runner";
import { scheduledJobs } from "@/app/scheduler/scheduled-jobs";
import { resetContentAuditStoreForTesting } from "@/src/modules/audit/infrastructure/audit-store";
import {
  createEpisode,
  removeEpisode,
  restoreEpisode,
  trashEpisode,
} from "@/src/modules/episodes/application/episode-service";
import {
  canPrepareEpisodes,
  canPublishEpisode,
  canRemoveEpisode,
  canReviewEpisodes,
  resolveEpisodeScope,
} from "@/src/modules/episodes/domain/episode-authorization";
import { resolveEpisodeRemovalKind } from "@/src/modules/episodes/domain/episode-state";
import type { EpisodeActor } from "@/src/modules/episodes/domain/episode-types";
import {
  getEpisodeStore,
  resetEpisodeStoreForTesting,
} from "@/src/modules/episodes/infrastructure/episode-store";
import type { AccessClaims, MemberRole, StaffTier, UserRole } from "@/src/modules/identity/domain/auth-types";
import type { StaffScope } from "@/src/modules/identity/domain/staff-scopes";
import { canManageMedia, canUploadMedia } from "@/src/modules/media/domain/media-authorization";

function memberClaims(sub: string, roles: MemberRole[]): AccessClaims {
  return { sub, sessionId: `s-${sub}`, emailVerified: true, aud: "member", roles, type: "access" };
}

function staffClaims(sub: string, staffTier: StaffTier, scopes: StaffScope[]): AccessClaims {
  return { sub, sessionId: `s-${sub}`, emailVerified: true, aud: "staff", staffTier, scopes, type: "access" };
}

/** A member principal: `roles` is the member vocabulary, the audience is `member`. */
function member(sub: string, roles: MemberRole[]): EpisodeActor {
  return { id: sub, roles: roles as UserRole[], claims: memberClaims(sub, roles) };
}

/** A staff principal: no member roles; the tier and the scopes carry the authority (D5). */
function staff(sub: string, staffTier: StaffTier, scopes: StaffScope[]): EpisodeActor {
  return { id: sub, roles: [], claims: staffClaims(sub, staffTier, scopes) };
}

const author = member("u-author", ["scholar"]);
const other = member("u-other", ["scholar"]);
const learner = member("u-learner", ["learner"]);
const reviewer = staff("u-admin", "admin", ["content-review"]);
const moderator = staff("u-moderator", "admin", ["moderation"]);
const owner = staff("u-owner", "owner", []);

const NOW = new Date("2026-12-12T00:00:00.000Z");
const DAY_MS = 24 * 60 * 60 * 1000;

async function draft(actor: EpisodeActor = author) {
  return createEpisode(actor, { researchItemId: "paper-1", title: "T", narrationLanguage: "en" });
}

/** Writes an episode straight into the store with an aged removal. */
function ageRemoval(id: string, removedAt: string, removedBy?: string) {
  const store = getEpisodeStore();
  const current = store.episodes.get(id);

  if (!current) {
    throw new Error(`No episode ${id} to age`);
  }

  store.episodes.set(id, {
    ...current,
    status: "removed",
    removedAt,
    removedBy: removedBy ?? current.authorId,
    removalReason: removedBy ? "Policy" : undefined,
    updatedAt: removedAt,
  });
}

describe("the episode predicates take claims (spec §5.4, §6.1, D5)", () => {
  it("lets a member scholar prepare and nobody else", () => {
    expect(canPrepareEpisodes(author.claims)).toBe(true);
    expect(canPrepareEpisodes(learner.claims)).toBe(false);
    // Staff never author an episode under D5 — that is what keeps `removedBy` a reliable kind.
    expect(canPrepareEpisodes(reviewer.claims)).toBe(false);
    expect(canPrepareEpisodes(owner.claims)).toBe(false);
  });

  it("reviews on content-review and removes on moderation, which are different grants", () => {
    expect(canReviewEpisodes(reviewer.claims)).toBe(true);
    expect(canReviewEpisodes(owner.claims)).toBe(true);
    expect(canReviewEpisodes(moderator.claims)).toBe(false);

    expect(canRemoveEpisode(moderator.claims)).toBe(true);
    expect(canRemoveEpisode(owner.claims)).toBe(true);
    // Reviewing is not removing (spec §5.4 row 3, §6.1).
    expect(canRemoveEpisode(reviewer.claims)).toBe(false);
    expect(canRemoveEpisode(author.claims)).toBe(false);
  });

  it("publishes any draft for a reviewer and only its own for an author", () => {
    const mine = { id: "ep-1", authorId: author.id } as never;

    expect(canPublishEpisode(reviewer, mine)).toBe(true);
    expect(canPublishEpisode(moderator, mine)).toBe(false);
    expect(canPublishEpisode(author, mine)).toBe(true);
    expect(canPublishEpisode(other, mine)).toBe(false);
  });

  it("scopes a reviewer to every episode and a scholar to their own", () => {
    expect(resolveEpisodeScope(reviewer)).toEqual({ kind: "all" });
    expect(resolveEpisodeScope(owner)).toEqual({ kind: "all" });
    expect(resolveEpisodeScope(member("u-x", ["scholar"]))).toEqual({
      kind: "author",
      authorId: "u-x",
    });
  });
});

describe("the media predicates take claims (spec §6.1)", () => {
  it("manages media on media-manager, with the owner implicit", () => {
    expect(canManageMedia(staff("u-media", "admin", ["media-manager"]).claims)).toBe(true);
    expect(canManageMedia(owner.claims)).toBe(true);
    expect(canManageMedia(reviewer.claims)).toBe(false);
    expect(canManageMedia(author.claims)).toBe(false);
  });

  it("uploads as a member scholar or a media-manager", () => {
    expect(canUploadMedia(author.claims)).toBe(true);
    expect(canUploadMedia(staff("u-media", "admin", ["media-manager"]).claims)).toBe(true);
    expect(canUploadMedia(owner.claims)).toBe(true);
    expect(canUploadMedia(learner.claims)).toBe(false);
    expect(canUploadMedia(reviewer.claims)).toBe(false);
  });
});

describe("the episode creator trash window (spec §5.4)", () => {
  beforeEach(() => {
    resetEpisodeStoreForTesting();
    resetContentAuditStoreForTesting();
  });

  it("trashes the author's own episode and derives the kind from the actor", async () => {
    const episode = await draft();

    const trashed = await trashEpisode(author, episode.id);

    expect(trashed.status).toBe("removed");
    expect(trashed.removalReason).toBeUndefined();
    expect(resolveEpisodeRemovalKind(trashed)).toBe("author_trash");
  });

  it("resolves another scholar's episode to 404, not 403", async () => {
    const episode = await draft();

    await expect(trashEpisode(other, episode.id)).rejects.toMatchObject({ code: "EPISODE_NOT_FOUND" });
  });

  it("refuses a staff principal outright", async () => {
    const episode = await draft();

    await expect(trashEpisode(moderator, episode.id)).rejects.toMatchObject({
      code: "EPISODE_FORBIDDEN",
    });
  });

  it("restores only the author's own trash, back to draft", async () => {
    const episode = await draft();
    await trashEpisode(author, episode.id);

    const restored = await restoreEpisode(author, episode.id);

    expect(restored.status).toBe("draft");
    expect(restored.removedAt).toBeUndefined();
  });

  it("refuses to restore a staff takedown", async () => {
    const episode = await draft();
    await removeEpisode(moderator, episode.id, { reason: "Policy" });

    await expect(restoreEpisode(author, episode.id)).rejects.toMatchObject({
      code: "EPISODE_CONFLICT",
    });
  });
});

describe("the episode-trash purge job (spec §5.4)", () => {
  beforeEach(() => {
    resetEpisodeStoreForTesting();
    resetContentAuditStoreForTesting();
  });

  it("purges an author trash past the window and never a staff takedown", async () => {
    const trashed = await draft();
    const takenDown = await draft();
    await trashEpisode(author, trashed.id);
    await removeEpisode(moderator, takenDown.id, { reason: "Policy" });

    const old = new Date(NOW.getTime() - 31 * DAY_MS).toISOString();
    ageRemoval(trashed.id, old);
    ageRemoval(takenDown.id, old, moderator.id);

    const purged = await runEpisodeTrashPurge({ now: () => NOW });

    expect(purged).toBe(1);
    expect(getEpisodeStore().episodes.has(trashed.id)).toBe(false);
    expect(getEpisodeStore().episodes.has(takenDown.id)).toBe(true);
  });

  it("leaves a trash that is still inside the window", async () => {
    const trashed = await draft();
    await trashEpisode(author, trashed.id);

    ageRemoval(trashed.id, new Date(NOW.getTime() - 5 * DAY_MS).toISOString());

    expect(await runEpisodeTrashPurge({ now: () => NOW })).toBe(0);
    expect(getEpisodeStore().episodes.has(trashed.id)).toBe(true);
  });

  it("is registered as a recurring job with its own cadence", () => {
    expect(EPISODE_TRASH_PURGE_TICK_MS).toBeGreaterThan(0);
    expect(scheduledJobs.map((job) => job.name)).toContain("episode-trash-purge");
  });
});
