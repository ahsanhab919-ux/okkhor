import { vi } from "vitest";

import {
  createContentItem,
  getContentItem,
  getItemForReview,
  listContentItems,
  listItemsForReview,
  reviewContentItem,
  updateContentItem,
} from "@/src/modules/content/application/content-service";
import { canAuthor } from "@/src/modules/content/domain/content-authorization";
import { createItemSchema, updateItemSchema } from "@/src/modules/content/domain/content-schemas";
import type { ContentAuthor, ResearchItem } from "@/src/modules/content/domain/content-types";
import {
  getMemoryContentRepository,
  resetContentStoreForTesting,
} from "@/src/modules/content/infrastructure/content-store";
import type { AccessClaims, MemberRole } from "@/src/modules/identity/domain/auth-types";
import type { StaffScope } from "@/src/modules/identity/domain/staff-scopes";

/** A member principal: `roles` from the member vocabulary, the audience is `member`. */
function memberClaims(sub: string, roles: MemberRole[]): AccessClaims {
  return { sub, sessionId: `s-${sub}`, emailVerified: true, aud: "member", roles, type: "access" };
}

/** A staff principal: authority rides on the granted scopes, never a member role (D5). */
function staffClaims(sub: string, scopes: StaffScope[]): AccessClaims {
  return {
    sub,
    sessionId: `s-${sub}`,
    emailVerified: true,
    aud: "staff",
    staffTier: "admin",
    scopes,
    type: "access",
  };
}

const scholar: ContentAuthor = {
  id: "user-scholar",
  roles: ["scholar"],
  claims: memberClaims("user-scholar", ["scholar"]),
};
const learner: ContentAuthor = {
  id: "user-learner",
  roles: ["learner"],
  claims: memberClaims("user-learner", ["learner"]),
};
const admin: ContentAuthor = {
  id: "user-admin",
  roles: ["admin"],
  claims: staffClaims("user-admin", ["content-review"]),
};

function buildItem(overrides: Partial<ResearchItem> & { id: string }): ResearchItem {
  return {
    title: "Title",
    abstract: "Abstract",
    summaryBn: "সারসংক্ষেপ",
    sourceLanguage: "en",
    tags: [],
    status: "published",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("content input schemas", () => {
  it("applies defaults for a minimal create payload", () => {
    const parsed = createItemSchema.parse({ title: "T", abstract: "A", summaryBn: "S" });

    expect(parsed).toMatchObject({ sourceLanguage: "en", tags: [], status: "draft" });
  });

  it("rejects an empty title", () => {
    const result = createItemSchema.safeParse({ title: "", abstract: "A", summaryBn: "S" });

    expect(result.success).toBe(false);
  });

  it("accepts a partial update and preserves the concurrency token", () => {
    const parsed = updateItemSchema.parse({ title: "Only the title", updatedAt: "2026-01-01T00:00:00.000Z" });

    expect(parsed).toEqual({ title: "Only the title", updatedAt: "2026-01-01T00:00:00.000Z" });
  });

  it("restricts an author's status choice to draft or submitted", () => {
    const base = { title: "T", abstract: "A", summaryBn: "S" };

    expect(createItemSchema.safeParse({ ...base, status: "submitted" }).success).toBe(true);
    expect(createItemSchema.safeParse({ ...base, status: "published" }).success).toBe(false);
    expect(updateItemSchema.safeParse({ status: "under_review" }).success).toBe(false);
  });

  it("caps each tag at 50 characters and the count at 20", () => {
    const base = { title: "T", abstract: "A", summaryBn: "S" };

    expect(createItemSchema.safeParse({ ...base, tags: ["x".repeat(50)] }).success).toBe(true);
    expect(createItemSchema.safeParse({ ...base, tags: ["x".repeat(51)] }).success).toBe(false);
    expect(
      createItemSchema.safeParse({ ...base, tags: Array.from({ length: 21 }, () => "t") }).success,
    ).toBe(false);
  });
});

describe("canAuthor", () => {
  it("allows scholars only and denies staff or learners (D5)", () => {
    expect(canAuthor(scholar.claims)).toBe(true);
    expect(canAuthor(learner.claims)).toBe(false);
    // A staff account cannot author at all — that is what keeps `removedBy` a reliable kind (D5).
    expect(canAuthor(admin.claims)).toBe(false);
  });
});

describe("content authoring service", () => {
  beforeEach(() => {
    resetContentStoreForTesting();
  });

  it("stamps authorship, timestamps, and a draft status on create", async () => {
    const item = await createContentItem(scholar, { title: "T", abstract: "A", summaryBn: "S" });

    expect(item.status).toBe("draft");
    expect(item.authorId).toBe(scholar.id);
    expect(item.updatedBy).toBe(scholar.id);
    expect(item.publishedAt).toBeUndefined();
    expect(item.createdAt).toBe(item.updatedAt);
  });

  it("stamps submittedAt when creating an item that is already submitted", async () => {
    const item = await createContentItem(scholar, {
      title: "T",
      abstract: "A",
      summaryBn: "S",
      status: "submitted",
    });

    expect(item.status).toBe("submitted");
    expect(item.submittedAt).toBeTruthy();
    expect(item.publishedAt).toBeUndefined();
  });

  it("denies learners with a 403 content error", async () => {
    await expect(createContentItem(learner, { title: "T", abstract: "A", summaryBn: "S" })).rejects.toMatchObject({
      code: "CONTENT_FORBIDDEN",
      status: 403,
    });
  });

  it("rejects an invalid create payload with a 400 content error", async () => {
    await expect(createContentItem(scholar, { title: "", abstract: "A", summaryBn: "S" })).rejects.toMatchObject({
      code: "CONTENT_VALIDATION_FAILED",
      status: 400,
    });
  });

  it("submits a draft on update and stamps submittedAt once", async () => {
    const created = await createContentItem(scholar, { title: "T", abstract: "A", summaryBn: "S" });

    const submitted = await updateContentItem(scholar, created.id, { status: "submitted" });

    expect(submitted.status).toBe("submitted");
    expect(submitted.submittedAt).toBeTruthy();
    expect(submitted.publishedAt).toBeUndefined();
  });

  it("locks an item that is already submitted against further authoring edits", async () => {
    const created = await createContentItem(scholar, {
      title: "T",
      abstract: "A",
      summaryBn: "S",
      status: "submitted",
    });

    await expect(updateContentItem(scholar, created.id, { title: "Edit" })).rejects.toMatchObject({
      code: "CONTENT_CONFLICT",
      status: 409,
    });
  });

  it("returns 404 for an unknown id", async () => {
    await expect(updateContentItem(scholar, "missing", { title: "T" })).rejects.toMatchObject({
      code: "CONTENT_ITEM_NOT_FOUND",
      status: 404,
    });
  });

  it("rejects a stale write with a 409 conflict", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-05-01T00:00:00.000Z"));

    try {
      const created = await createContentItem(scholar, { title: "T", abstract: "A", summaryBn: "S" });

      vi.setSystemTime(new Date("2026-05-01T00:00:10.000Z"));
      const edited = await updateContentItem(scholar, created.id, { title: "First edit", updatedAt: created.updatedAt });

      expect(edited.updatedAt).not.toBe(created.updatedAt);

      vi.setSystemTime(new Date("2026-05-01T00:00:20.000Z"));

      await expect(
        updateContentItem(scholar, created.id, { title: "Stale edit", updatedAt: created.updatedAt }),
      ).rejects.toMatchObject({ code: "CONTENT_CONFLICT", status: 409 });
    } finally {
      vi.useRealTimers();
    }
  });

  it("lists items regardless of status through the authoring read path", async () => {
    await createContentItem(scholar, { title: "Draft", abstract: "A", summaryBn: "S" });

    const items = await listContentItems(scholar);

    expect(items).toHaveLength(1);
    expect(await getContentItem(scholar, items[0].id)).toMatchObject({ title: "Draft", status: "draft" });
  });

  it("hides another author's draft from a scholar and shows it to an admin", async () => {
    const other: ContentAuthor = {
      id: "user-other",
      roles: ["scholar"],
      claims: memberClaims("user-other", ["scholar"]),
    };
    const draft = await createContentItem(scholar, { title: "Secret", abstract: "A", summaryBn: "S" });

    expect(await listContentItems(other)).toHaveLength(0);
    await expect(getContentItem(other, draft.id)).rejects.toMatchObject({
      code: "CONTENT_ITEM_NOT_FOUND",
      status: 404,
    });

    expect(await listContentItems(admin)).toHaveLength(1);
    expect((await getContentItem(admin, draft.id)).id).toBe(draft.id);
  });
});

describe("content review service", () => {
  beforeEach(() => {
    resetContentStoreForTesting();
  });

  it("denies a scholar the review reads with a 403 content error", async () => {
    await expect(listItemsForReview(scholar)).rejects.toMatchObject({
      code: "CONTENT_FORBIDDEN",
      status: 403,
    });
  });

  it("lists and fetches any item for an administrator", async () => {
    await createContentItem(scholar, { title: "T", abstract: "A", summaryBn: "S", status: "submitted" });

    const items = await listItemsForReview(admin, "submitted");

    expect(items).toHaveLength(1);
    expect((await getItemForReview(admin, items[0].id)).id).toBe(items[0].id);
  });

  it("rejects a decision on an item that is not in review with 409", async () => {
    const draft = await createContentItem(scholar, { title: "T", abstract: "A", summaryBn: "S" });

    await expect(reviewContentItem(admin, draft.id, { status: "published" })).rejects.toMatchObject({
      code: "CONTENT_CONFLICT",
      status: 409,
    });
  });

  it("publishes a submitted item and records the reviewer", async () => {
    const submitted = await createContentItem(scholar, {
      title: "T",
      abstract: "A",
      summaryBn: "S",
      status: "submitted",
      // Publishing now requires a resolvable citation (`§4.9`).
      paperDoi: "10.1000/xyz",
    });

    const published = await reviewContentItem(admin, submitted.id, { status: "published" });

    expect(published.status).toBe("published");
    expect(published.publishedAt).toBeTruthy();
    expect(published.reviewedBy).toBe(admin.id);
    expect(published.reviewedAt).toBeTruthy();
  });

  it("rejects publishing an item that carries no Bangla summary", async () => {
    const submitted = await createContentItem(scholar, { title: "T", abstract: "A", status: "submitted" });

    await expect(reviewContentItem(admin, submitted.id, { status: "published" })).rejects.toMatchObject({
      code: "CONTENT_VALIDATION_FAILED",
      status: 400,
    });
  });

  it("sends an item back with changes_requested and records the note", async () => {
    const submitted = await createContentItem(scholar, {
      title: "T",
      abstract: "A",
      summaryBn: "S",
      status: "submitted",
    });

    const decided = await reviewContentItem(admin, submitted.id, {
      status: "changes_requested",
      reviewNote: "Add sources.",
    });

    expect(decided.status).toBe("changes_requested");
    expect(decided.reviewNote).toBe("Add sources.");
  });
});

describe("memory content repository authoring surface", () => {
  beforeEach(() => {
    resetContentStoreForTesting();
  });

  it("returns drafts by id but hides missing ids", async () => {
    const repository = getMemoryContentRepository();
    await repository.createItem(buildItem({ id: "draft", status: "draft" }));

    expect((await repository.getItemById("draft"))?.id).toBe("draft");
    expect(await repository.getItemById("missing")).toBeUndefined();
  });

  it("orders the authoring list by last edit, newest first", async () => {
    const repository = getMemoryContentRepository();
    await repository.createItem(buildItem({ id: "a", updatedAt: "2026-01-01T00:00:00.000Z" }));
    await repository.createItem(buildItem({ id: "b", updatedAt: "2026-03-01T00:00:00.000Z" }));
    await repository.createItem(buildItem({ id: "c", updatedAt: "2026-02-01T00:00:00.000Z" }));

    expect((await repository.listItems({ kind: "all" })).map((item) => item.id)).toEqual(["b", "c", "a"]);
  });

  it("returns only the author's rows for an author scope", async () => {
    const repository = getMemoryContentRepository();
    await repository.createItem(buildItem({ id: "a", authorId: "user-1" }));
    await repository.createItem(buildItem({ id: "b", authorId: "user-2" }));

    expect((await repository.listItems({ kind: "author", authorId: "user-1" })).map((i) => i.id)).toEqual(["a"]);
  });

  it("writes only when the stored updatedAt still matches", async () => {
    const repository = getMemoryContentRepository();
    await repository.createItem(buildItem({ id: "a", updatedAt: "2026-01-01T00:00:00.000Z" }));
    const next = buildItem({ id: "a", title: "Edited", updatedAt: "2026-01-02T00:00:00.000Z" });

    expect(await repository.updateItemIfUnchanged(next, "2026-01-03T00:00:00.000Z")).toBe(false);

    expect(await repository.updateItemIfUnchanged(next, "2026-01-01T00:00:00.000Z")).toBe(true);
    expect((await repository.getItemById("a"))?.title).toBe("Edited");
  });
});
