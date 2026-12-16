import { beforeEach, describe, expect, it } from "vitest";

import {
  CONTENT_TRASH_PURGE_TICK_MS,
  runContentTrashPurge,
} from "@/app/scheduler/content-trash-purge-runner";
import { scheduledJobs } from "@/app/scheduler/scheduled-jobs";
import {
  getContentAuditStore,
  resetContentAuditStoreForTesting,
} from "@/src/modules/audit/infrastructure/audit-store";
import { resolveContentScope } from "@/src/modules/content/domain/content-access";
import {
  canAuthor,
  canModerateContent,
  canReviewContent,
} from "@/src/modules/content/domain/content-authorization";
import { resolveRemovalKind } from "@/src/modules/content/domain/content-state";
import type { ContentAuthor, ContentRepository } from "@/src/modules/content/domain/content-types";
import {
  createContentItem,
  removeContentItem,
  restoreContentItem,
  trashContentItem,
} from "@/src/modules/content/application/content-service";
import {
  getContentStore,
  getMemoryContentRepository,
  resetContentStoreForTesting,
} from "@/src/modules/content/infrastructure/content-store";
import {
  getEpisodeStore,
  resetEpisodeStoreForTesting,
} from "@/src/modules/episodes/infrastructure/episode-store";
import type { AccessClaims, MemberRole, StaffTier } from "@/src/modules/identity/domain/auth-types";
import type { StaffScope } from "@/src/modules/identity/domain/staff-scopes";

/** A member principal: `roles` is the member vocabulary, the audience is `member`. */
function member(sub: string, roles: MemberRole[]): ContentAuthor {
  return {
    id: sub,
    roles,
    claims: {
      sub,
      sessionId: `s-${sub}`,
      emailVerified: true,
      aud: "member",
      roles,
      type: "access",
    } satisfies AccessClaims,
  };
}

/** A staff principal: no member roles, the tier and the scopes carry the authority (D5). */
function staff(sub: string, staffTier: StaffTier, scopes: StaffScope[]): ContentAuthor {
  return {
    id: sub,
    roles: [],
    claims: {
      sub,
      sessionId: `s-${sub}`,
      emailVerified: true,
      aud: "staff",
      staffTier,
      scopes,
      type: "access",
    } satisfies AccessClaims,
  };
}

const scholar = (sub = "u-scholar") => member(sub, ["scholar"]);
const learner = member("u-learner", ["learner"]);
const reviewer = staff("u-admin", "admin", ["content-review"]);
const moderator = staff("u-moderator", "admin", ["moderation"]);
const owner = staff("u-owner", "owner", []);

const NOW = new Date("2026-12-12T00:00:00.000Z");
const DAY_MS = 24 * 60 * 60 * 1000;

/** Writes an item straight into the store with an aged `removedAt`. */
function ageTakedown(id: string, removedAt: string, removedBy?: string) {
  const store = getContentStore();
  const current = store.items.get(id);

  if (!current) {
    throw new Error(`No item ${id} to age`);
  }

  store.items.set(id, {
    ...current,
    status: "removed",
    removedAt,
    removedBy: removedBy ?? current.authorId,
    removalReason: removedBy ? "Policy" : undefined,
    updatedAt: removedAt,
  });
}

describe("the content predicates take claims (spec §5.4, D5)", () => {
  it("lets a scholar author and nobody else", () => {
    expect(canAuthor(scholar().claims)).toBe(true);
    expect(canAuthor(learner.claims)).toBe(false);
    // Staff cannot author at all under D5 — that is what keeps `removedBy` a reliable kind.
    expect(canAuthor(reviewer.claims)).toBe(false);
    expect(canAuthor(owner.claims)).toBe(false);
  });

  it("reviews on the content-review scope, with the owner implicit", () => {
    expect(canReviewContent(reviewer.claims)).toBe(true);
    expect(canReviewContent(owner.claims)).toBe(true);
    expect(canReviewContent(scholar().claims)).toBe(false);
    expect(canReviewContent(learner.claims)).toBe(false);
  });

  it("takes content down on the moderation scope, which content-review does not imply", () => {
    expect(canModerateContent(moderator.claims)).toBe(true);
    expect(canModerateContent(owner.claims)).toBe(true);
    // Reviewing is not removing: `content-review` must not carry the takedown power (spec §5.4 row 3, §6.1).
    expect(canModerateContent(reviewer.claims)).toBe(false);
    expect(canModerateContent(scholar().claims)).toBe(false);
  });

  it("scopes a reviewer to every item and a scholar to their own", () => {
    expect(resolveContentScope(reviewer)).toEqual({ kind: "all" });
    expect(resolveContentScope(owner)).toEqual({ kind: "all" });
    expect(resolveContentScope(scholar("u-x"))).toEqual({ kind: "author", authorId: "u-x" });
  });
});

describe("the staff takedown needs the moderation scope (spec §5.4 row 3, §6.1)", () => {
  beforeEach(() => {
    resetContentStoreForTesting();
    resetContentAuditStoreForTesting();
    resetEpisodeStoreForTesting();
  });

  it("refuses a content-review-only admin and allows a moderator", async () => {
    const author = scholar();
    const item = await createContentItem(author, { title: "T", abstract: "A", summaryBn: "S" });

    await expect(removeContentItem(reviewer, item.id, { reason: "Policy" })).rejects.toMatchObject({
      code: "CONTENT_FORBIDDEN",
    });
    await expect(removeContentItem(moderator, item.id, { reason: "Policy" })).resolves.toMatchObject({
      status: "removed",
      removalReason: "Policy",
    });
  });

  it("escalates an item in the author's own trash to a permanent takedown", async () => {
    const author = scholar();
    const item = await createContentItem(author, { title: "T", abstract: "A", summaryBn: "S" });
    await trashContentItem(author, item.id);

    // An author's (restorable) trash must not shield an item from a policy removal — the moderator
    // can escalate it, and the re-stamped `removedBy` closes the restore window.
    const taken = await removeContentItem(moderator, item.id, { reason: "Policy" });

    expect(taken.status).toBe("removed");
    expect(taken.removedBy).toBe(moderator.id);
    expect(resolveRemovalKind(taken)).toBe("staff_takedown");
    await expect(restoreContentItem(author, item.id)).rejects.toMatchObject({
      code: "CONTENT_CONFLICT",
      status: 409,
    });
  });

  it("refuses a second takedown of an item staff already removed", async () => {
    const item = await createContentItem(scholar(), { title: "T", abstract: "A", summaryBn: "S" });

    await removeContentItem(moderator, item.id, { reason: "Policy" });

    await expect(removeContentItem(moderator, item.id, { reason: "Again" })).rejects.toMatchObject({
      code: "CONTENT_CONFLICT",
      status: 409,
    });
  });
});

describe("the creator trash window (spec §5.4)", () => {
  beforeEach(() => {
    resetContentStoreForTesting();
    resetContentAuditStoreForTesting();
    resetEpisodeStoreForTesting();
  });

  it("trashes the author's own item and derives the kind from the actor", async () => {
    const author = scholar();
    const item = await createContentItem(author, { title: "T", abstract: "A", summaryBn: "S" });

    const trashed = await trashContentItem(author, item.id);

    expect(trashed.status).toBe("removed");
    expect(trashed.removedBy).toBe(author.id);
    expect(resolveRemovalKind(trashed)).toBe("author_trash");
  });

  it("resolves another scholar's item to 404, not 403, so existence is not probeable", async () => {
    const owned = await createContentItem(scholar("u-a"), { title: "T", abstract: "A", summaryBn: "S" });

    await expect(trashContentItem(scholar("u-b"), owned.id)).rejects.toMatchObject({
      code: "CONTENT_ITEM_NOT_FOUND",
      status: 404,
    });
  });

  it("refuses a staff principal the trash path outright", async () => {
    const item = await createContentItem(scholar("u-a"), { title: "T", abstract: "A", summaryBn: "S" });

    await expect(trashContentItem(reviewer, item.id)).rejects.toMatchObject({
      code: "CONTENT_FORBIDDEN",
      status: 403,
    });
  });

  it("restores a trashed item to draft and clears the takedown stamps", async () => {
    const author = scholar();
    const item = await createContentItem(author, { title: "T", abstract: "A", summaryBn: "S" });
    await trashContentItem(author, item.id);

    const restored = await restoreContentItem(author, item.id);

    expect(restored.status).toBe("draft");
    expect(restored.removedAt).toBeUndefined();
    expect(restored.removedBy).toBeUndefined();
    expect(resolveRemovalKind(restored)).toBeUndefined();
  });

  it("refuses to restore an item a staff member took down", async () => {
    const author = scholar();
    const item = await createContentItem(author, { title: "T", abstract: "A", summaryBn: "S" });
    ageTakedown(item.id, "2026-12-01T00:00:00.000Z", "u-admin");

    await expect(restoreContentItem(author, item.id)).rejects.toMatchObject({
      code: "CONTENT_CONFLICT",
      status: 409,
    });
    expect(resolveRemovalKind(getContentStore().items.get(item.id)!)).toBe("staff_takedown");
  });

  it("journals the trash and the restore on the existing audit vocabulary", async () => {
    const author = scholar();
    const item = await createContentItem(author, { title: "T", abstract: "A", summaryBn: "S" });
    await trashContentItem(author, item.id);
    await restoreContentItem(author, item.id);

    expect(getContentAuditStore().events.map((event) => event.action)).toEqual([
      "content_item.removed",
      "content_item.unpublished",
    ]);
  });
});

describe("the content-trash purge job (spec §5.4)", () => {
  beforeEach(() => {
    resetContentStoreForTesting();
    resetContentAuditStoreForTesting();
    resetEpisodeStoreForTesting();
  });

  it("purges an author-trashed item once the ~30-day window has elapsed", async () => {
    const author = scholar();
    const item = await createContentItem(author, { title: "T", abstract: "A", summaryBn: "S" });
    await trashContentItem(author, item.id);
    ageTakedown(item.id, new Date(NOW.getTime() - 31 * DAY_MS).toISOString());

    expect(await runContentTrashPurge({ now: () => NOW })).toBe(1);
    expect(getContentStore().items.has(item.id)).toBe(false);
  });

  it("leaves an item still inside the window alone", async () => {
    const author = scholar();
    const item = await createContentItem(author, { title: "T", abstract: "A", summaryBn: "S" });
    await trashContentItem(author, item.id);

    expect(await runContentTrashPurge({ now: () => NOW })).toBe(0);
    expect(getContentStore().items.has(item.id)).toBe(true);
  });

  it("never purges a staff takedown, however old", async () => {
    const item = await createContentItem(scholar(), { title: "T", abstract: "A", summaryBn: "S" });
    ageTakedown(item.id, new Date(NOW.getTime() - 400 * DAY_MS).toISOString(), "u-admin");

    expect(await runContentTrashPurge({ now: () => NOW })).toBe(0);
    expect(getContentStore().items.has(item.id)).toBe(true);
  });

  it("refuses to purge an item an episode still references", async () => {
    const author = scholar();
    const item = await createContentItem(author, { title: "T", abstract: "A", summaryBn: "S" });
    await trashContentItem(author, item.id);
    ageTakedown(item.id, new Date(NOW.getTime() - 31 * DAY_MS).toISOString());
    getEpisodeStore().episodes.set("ep-1", {
      id: "ep-1",
      researchItemId: item.id,
      title: "Episode",
      narrationLanguage: "bn",
      accessLevel: "free",
      status: "published",
      tags: [],
      captionTracks: [],
      createdAt: NOW.toISOString(),
      updatedAt: NOW.toISOString(),
    });

    expect(await runContentTrashPurge({ now: () => NOW })).toBe(0);
    expect(getContentStore().items.has(item.id)).toBe(true);
  });

  it("leaves an item the author restored after the worklist was built", async () => {
    const author = scholar();
    const item = await createContentItem(author, { title: "T", abstract: "A", summaryBn: "S" });
    await trashContentItem(author, item.id);
    ageTakedown(item.id, new Date(NOW.getTime() - 31 * DAY_MS).toISOString());

    const base = getMemoryContentRepository();
    const racing: ContentRepository = {
      ...base,
      async purgeItem(id, cutoff) {
        // The author restores the item in the gap between the worklist read and the delete, so the
        // delete must re-check the predicate itself instead of trusting the stale listing.
        await restoreContentItem(author, id);

        return base.purgeItem(id, cutoff);
      },
    };

    expect(await runContentTrashPurge({ now: () => NOW, repository: racing })).toBe(0);
    expect(getContentStore().items.has(item.id)).toBe(true);
  });

  it("registers on the composition-root schedule", () => {
    const job = scheduledJobs.find((candidate) => candidate.name === "content-trash-purge");

    expect(job?.intervalMs).toBe(CONTENT_TRASH_PURGE_TICK_MS);
  });
});
