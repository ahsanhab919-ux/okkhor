import { randomUUID } from "node:crypto";

import { resolvePaperPdfOnWrite } from "@/app/api/content/items/resolve-pdf-on-write";
import { getContentAuditStore, resetContentAuditStoreForTesting } from "@/src/modules/audit/infrastructure/audit-store";
import {
  createContentItem,
  getPublishedItem,
  removeContentItem,
  reviewContentItem,
  unpublishContentItem,
} from "@/src/modules/content/application/content-service";
import type { ContentAuthor } from "@/src/modules/content/domain/content-types";
import { resetContentStoreForTesting } from "@/src/modules/content/infrastructure/content-store";
import type { AccessClaims } from "@/src/modules/identity/domain/auth-types";
import { completeAssetUpload, createBatch } from "@/src/modules/media/application/media-service";
import type { MediaActor } from "@/src/modules/media/domain/media-types";
import { getMemoryObjectStore } from "@/src/modules/media/infrastructure/memory-object-store";
import { resetMediaRepositoryForTesting } from "@/src/modules/media/infrastructure/media-repository";
import { resetObjectStoreForTesting } from "@/src/modules/media/infrastructure/object-store";
import { resetTranscodeJobsStoreForTesting } from "@/src/modules/media/infrastructure/transcode-jobs-repository";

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

/**
 * A staff principal. Its authority rides entirely on the scopes (D5): `content-review` for
 * review/unpublish, `moderation` for the take-down, and `media-manager` so the PDF ownership gate
 * still admits it when it resolves another scholar's asset.
 */
function adminClaims(sub: string): AccessClaims {
  return {
    sub,
    sessionId: `s-${sub}`,
    emailVerified: true,
    aud: "staff",
    staffTier: "admin",
    scopes: ["content-review", "moderation", "media-manager"],
    type: "access",
  };
}

const SCHOLAR: ContentAuthor = {
  id: "scholar-1",
  roles: ["scholar"],
  claims: memberClaims("scholar-1"),
};
const OTHER_SCHOLAR: ContentAuthor = {
  id: "scholar-2",
  roles: ["scholar"],
  claims: memberClaims("scholar-2"),
};
const ADMIN: ContentAuthor = {
  id: "admin-1",
  roles: ["admin"],
  claims: adminClaims("admin-1"),
};

const scholarActor: MediaActor = { id: SCHOLAR.id, roles: ["scholar"], claims: SCHOLAR.claims };
const otherActor: MediaActor = { id: OTHER_SCHOLAR.id, roles: ["scholar"], claims: OTHER_SCHOLAR.claims };

/** Creates a batch, simulates the direct-to-storage upload, and marks the asset `uploaded`. */
async function uploadAsset(
  actor: MediaActor,
  file: { filename: string; contentType: string; sizeBytes: number },
) {
  const { assets } = await createBatch(actor, { files: [file] });
  const asset = assets[0];

  getMemoryObjectStore().simulateUpload(asset.objectKey, file.sizeBytes);

  return completeAssetUpload(actor, asset.id);
}

function paperPdf() {
  return { filename: "paper.pdf", contentType: "application/pdf", sizeBytes: 2048 };
}

describe("content PDF ownership gate", () => {
  beforeEach(() => {
    resetContentStoreForTesting();
    resetContentAuditStoreForTesting();
    resetMediaRepositoryForTesting();
    resetObjectStoreForTesting();
    resetTranscodeJobsStoreForTesting();
  });

  it("accepts a PDF the author uploaded themselves and writes the canonical id back", async () => {
    const asset = await uploadAsset(scholarActor, paperPdf());

    const resolved = await resolvePaperPdfOnWrite(SCHOLAR, { paperPdfAssetId: asset.id });

    expect(resolved.paperPdfAssetId).toBe(asset.id);
  });

  it("rejects a PDF owned by another scholar (403)", async () => {
    const foreign = await uploadAsset(otherActor, paperPdf());

    await expect(
      resolvePaperPdfOnWrite(SCHOLAR, { paperPdfAssetId: foreign.id }),
    ).rejects.toMatchObject({ code: "MEDIA_FORBIDDEN", status: 403 });
  });

  it("rejects an unknown asset id (404)", async () => {
    await expect(
      resolvePaperPdfOnWrite(SCHOLAR, { paperPdfAssetId: randomUUID() }),
    ).rejects.toMatchObject({ code: "MEDIA_ASSET_NOT_FOUND", status: 404 });
  });

  it("rejects an asset whose upload has not finished (409)", async () => {
    const { assets } = await createBatch(scholarActor, { files: [paperPdf()] });

    await expect(
      resolvePaperPdfOnWrite(SCHOLAR, { paperPdfAssetId: assets[0].id }),
    ).rejects.toMatchObject({ code: "MEDIA_UPLOAD_INCOMPLETE", status: 409 });
  });

  it("rejects a non-document asset (400)", async () => {
    const video = await uploadAsset(scholarActor, {
      filename: "clip.mp4",
      contentType: "video/mp4",
      sizeBytes: 1024,
    });

    await expect(
      resolvePaperPdfOnWrite(SCHOLAR, { paperPdfAssetId: video.id }),
    ).rejects.toMatchObject({ code: "MEDIA_VALIDATION_FAILED", status: 400 });
  });

  it("lets an administrator resolve any scholar's PDF", async () => {
    const foreign = await uploadAsset(otherActor, paperPdf());

    const resolved = await resolvePaperPdfOnWrite(ADMIN, { paperPdfAssetId: foreign.id });

    expect(resolved.paperPdfAssetId).toBe(foreign.id);
  });

  it("passes a payload that names no asset through unchanged", async () => {
    const body = { title: "T", paperPdfAssetId: "" };

    await expect(resolvePaperPdfOnWrite(SCHOLAR, body)).resolves.toEqual(body);
  });
});

describe("content takedown and unpublish", () => {
  beforeEach(() => {
    resetContentStoreForTesting();
    resetContentAuditStoreForTesting();
  });

  async function seedPublishedItem(author: ContentAuthor = SCHOLAR) {
    const item = await createContentItem(author, {
      title: "Abrupt AMOC slowdown",
      abstract: "Pa/Th records from three cores.",
      summaryBn: "তিনটি কোর AMOC-এর আকস্মিক দুর্বলতা দেখায়।",
      sourceLanguage: "en",
      paperDoi: "10.1000/xyz",
      status: "submitted",
    });

    return reviewContentItem(ADMIN, item.id, { status: "published", updatedAt: item.updatedAt });
  }

  it("lets an administrator take down an item with a reason and journals it", async () => {
    const published = await seedPublishedItem();

    const removed = await removeContentItem(ADMIN, published.id, { reason: "Copyright claim." });

    expect(removed.status).toBe("removed");
    expect(removed.removedBy).toBe(ADMIN.id);
    expect(removed.removalReason).toBe("Copyright claim.");
    expect(removed.removedAt).toBeTruthy();

    const entries = getContentAuditStore().events;
    // The publish and the takedown are both journalled.
    expect(entries.map((entry) => entry.action).sort()).toEqual([
      "content_item.published",
      "content_item.removed",
    ]);
    const takedown = entries.find((entry) => entry.action === "content_item.removed");
    expect(takedown).toMatchObject({ entityId: published.id, actorId: ADMIN.id, reason: "Copyright claim." });
  });

  it("forbids a scholar from taking down an item (403)", async () => {
    const published = await seedPublishedItem(SCHOLAR);

    await expect(
      removeContentItem(SCHOLAR, published.id, { reason: "Nope." }),
    ).rejects.toMatchObject({ code: "CONTENT_FORBIDDEN", status: 403 });
  });

  it("requires a takedown reason (400)", async () => {
    const published = await seedPublishedItem();

    await expect(removeContentItem(ADMIN, published.id, { reason: "   " })).rejects.toMatchObject({
      code: "CONTENT_VALIDATION_FAILED",
      status: 400,
    });
  });

  it("conflicts when taking down an already-removed item (409)", async () => {
    const published = await seedPublishedItem();
    await removeContentItem(ADMIN, published.id, { reason: "First." });

    await expect(removeContentItem(ADMIN, published.id, { reason: "Again." })).rejects.toMatchObject({
      code: "CONTENT_CONFLICT",
      status: 409,
    });
  });

  it("removes a taken-down item from the published catalogue", async () => {
    const published = await seedPublishedItem();
    await removeContentItem(ADMIN, published.id, { reason: "Abuse." });

    await expect(getPublishedItem(published.id)).rejects.toMatchObject({
      code: "CONTENT_ITEM_NOT_FOUND",
      status: 404,
    });
  });

  it("lets an administrator unpublish a published item and journals it", async () => {
    const published = await seedPublishedItem();

    const draft = await unpublishContentItem(ADMIN, published.id);

    expect(draft.status).toBe("draft");
    expect(draft.publishedAt).toBeUndefined();

    const unpublished = getContentAuditStore().events.find(
      (entry) => entry.action === "content_item.unpublished",
    );
    expect(unpublished).toMatchObject({ entityId: published.id, actorId: ADMIN.id });
  });

  it("forbids a scholar from unpublishing (403)", async () => {
    const published = await seedPublishedItem(SCHOLAR);

    await expect(unpublishContentItem(SCHOLAR, published.id)).rejects.toMatchObject({
      code: "CONTENT_FORBIDDEN",
      status: 403,
    });
  });

  it("conflicts when unpublishing an item that is not published (409)", async () => {
    const draft = await createContentItem(SCHOLAR, {
      title: "Draft",
      abstract: "A.",
      summaryBn: "খসড়া",
      status: "draft",
    });

    await expect(unpublishContentItem(ADMIN, draft.id)).rejects.toMatchObject({
      code: "CONTENT_CONFLICT",
      status: 409,
    });
  });
});
