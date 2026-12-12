import {
  correctPublishedNotes,
  createContentItem,
  reviewContentItem,
} from "@/src/modules/content/application/content-service";
import type { ContentAuthor } from "@/src/modules/content/domain/content-types";
import { resetContentStoreForTesting } from "@/src/modules/content/infrastructure/content-store";
import type { AccessClaims } from "@/src/modules/identity/domain/auth-types";

/** A member principal: the audience is `member`. */
function memberClaims(sub: string): AccessClaims {
  return {
    sub,
    sessionId: `s-${sub}`,
    emailVerified: true,
    aud: "member",
    roles: ["scholar"],
    type: "access",
  };
}

/** A staff principal: authority rides on the `content-review` scope (D5). */
function reviewerClaims(sub: string): AccessClaims {
  return {
    sub,
    sessionId: `s-${sub}`,
    emailVerified: true,
    aud: "staff",
    staffTier: "admin",
    scopes: ["content-review"],
    type: "access",
  };
}

const scholar: ContentAuthor = { id: "user-scholar", roles: ["scholar"], claims: memberClaims("user-scholar") };
const admin: ContentAuthor = { id: "user-admin", roles: ["admin"], claims: reviewerClaims("user-admin") };

/** Take an item all the way to `published`, with the given citation fields. */
async function publishedItem(citation: { paperDoi?: string; sourceUrl?: string } = {}) {
  const created = await createContentItem(scholar, {
    title: "T",
    abstract: "A",
    summaryBn: "S",
    status: "submitted",
    ...citation,
  });

  return reviewContentItem(admin, created.id, { status: "published" });
}

describe("content publish gate", () => {
  beforeEach(() => {
    resetContentStoreForTesting();
  });

  it("refuses to publish an item with neither a DOI nor a source URL", async () => {
    const created = await createContentItem(scholar, {
      title: "T",
      abstract: "A",
      summaryBn: "S",
      status: "submitted",
    });

    await expect(reviewContentItem(admin, created.id, { status: "published" })).rejects.toMatchObject({
      code: "CONTENT_VALIDATION_FAILED",
      status: 400,
    });
  });

  it("publishes when the item carries a DOI", async () => {
    const item = await publishedItem({ paperDoi: "10.1000/xyz" });

    expect(item.status).toBe("published");
  });

  it("publishes when the item carries only a source URL", async () => {
    const item = await publishedItem({ sourceUrl: "https://example.com/paper" });

    expect(item.status).toBe("published");
  });
});

describe("post-publish corrections", () => {
  beforeEach(() => {
    resetContentStoreForTesting();
  });

  it("lets an administrator correct the notes without reopening review", async () => {
    const item = await publishedItem({ paperDoi: "10.1000/xyz" });

    const corrected = await correctPublishedNotes(admin, item.id, { notesEn: "Corrected note" });

    expect(corrected.status).toBe("published");
    expect(corrected.notesEn).toBe("Corrected note");
    expect(corrected.publishedAt).toBe(item.publishedAt);
    expect(corrected.updatedBy).toBe(admin.id);
  });

  it("keeps the citation on the corrected item", async () => {
    const item = await publishedItem({ paperDoi: "10.1000/xyz" });

    const corrected = await correctPublishedNotes(admin, item.id, { notesBn: "নোট" });

    expect(corrected.paperDoi).toBe("10.1000/xyz");
    expect(corrected.notesBn).toBe("নোট");
  });

  it("denies a non-admin with a 403 content error", async () => {
    const item = await publishedItem({ paperDoi: "10.1000/xyz" });

    await expect(correctPublishedNotes(scholar, item.id, { notesEn: "x" })).rejects.toMatchObject({
      code: "CONTENT_FORBIDDEN",
      status: 403,
    });
  });

  it("refuses to correct an item that is not published", async () => {
    const created = await createContentItem(scholar, { title: "T", abstract: "A", summaryBn: "S" });

    await expect(correctPublishedNotes(admin, created.id, { notesEn: "x" })).rejects.toMatchObject({
      code: "CONTENT_CONFLICT",
      status: 409,
    });
  });

  it("rejects a correction against a stale timestamp", async () => {
    const item = await publishedItem({ paperDoi: "10.1000/xyz" });

    await expect(
      correctPublishedNotes(admin, item.id, { notesEn: "x", updatedAt: "1999-01-01T00:00:00.000Z" }),
    ).rejects.toMatchObject({ code: "CONTENT_CONFLICT", status: 409 });
  });
});
