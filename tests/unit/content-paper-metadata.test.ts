import {
  createContentItem,
  getContentItem,
  updateContentItem,
} from "@/src/modules/content/application/content-service";
import { createItemSchema } from "@/src/modules/content/domain/content-schemas";
import type { ContentAuthor } from "@/src/modules/content/domain/content-types";
import { resetContentStoreForTesting } from "@/src/modules/content/infrastructure/content-store";

const scholar: ContentAuthor = {
  id: "user-scholar",
  roles: ["scholar"],
  claims: {
    sub: "user-scholar",
    sessionId: "s-user-scholar",
    emailVerified: true,
    aud: "member",
    roles: ["scholar"],
    type: "access",
  },
};

describe("content source-paper metadata", () => {
  beforeEach(() => {
    resetContentStoreForTesting();
  });

  it("parses and trims the paper and notes fields on the create payload", () => {
    const parsed = createItemSchema.parse({
      title: "T",
      abstract: "A",
      summaryBn: "S",
      notesEn: "Editorial notes",
      notesBn: "সম্পাদকীয় নোট",
      paperDoi: "10.1000/xyz",
      paperAuthors: ["  Ada Lovelace  "],
      paperVenue: "Nature",
      paperYear: 2024,
      paperPdfAssetId: "asset-1",
      paperPdfRedistributionAllowed: true,
    });

    expect(parsed.paperAuthors).toEqual(["Ada Lovelace"]);
    expect(parsed.paperYear).toBe(2024);
    expect(parsed.paperPdfRedistributionAllowed).toBe(true);
    expect(parsed.notesBn).toBe("সম্পাদকীয় নোট");
  });

  it("rejects a paper year outside the 1–9999 range", () => {
    const base = { title: "T", abstract: "A", summaryBn: "S" };

    expect(createItemSchema.safeParse({ ...base, paperYear: 0 }).success).toBe(false);
    expect(createItemSchema.safeParse({ ...base, paperYear: 10000 }).success).toBe(false);
  });

  it("persists paper metadata when an author creates an item", async () => {
    const created = await createContentItem(scholar, {
      title: "T",
      abstract: "A",
      summaryBn: "S",
      paperDoi: "10.1000/xyz",
      paperAuthors: ["Ada Lovelace", "Alan Turing"],
      paperVenue: "Nature",
      paperYear: 2024,
      paperPdfAssetId: "asset-1",
      paperPdfRedistributionAllowed: true,
    });

    await expect(getContentItem(scholar, created.id)).resolves.toMatchObject({
      paperDoi: "10.1000/xyz",
      paperAuthors: ["Ada Lovelace", "Alan Turing"],
      paperVenue: "Nature",
      paperYear: 2024,
      paperPdfAssetId: "asset-1",
      paperPdfRedistributionAllowed: true,
    });
  });

  it("edits one paper field without dropping the untouched ones", async () => {
    const created = await createContentItem(scholar, {
      title: "T",
      abstract: "A",
      summaryBn: "S",
      paperDoi: "10.1000/xyz",
      paperYear: 2024,
    });

    const updated = await updateContentItem(scholar, created.id, { paperVenue: "Science" });

    expect(updated.paperVenue).toBe("Science");
    expect(updated.paperDoi).toBe("10.1000/xyz");
    expect(updated.paperYear).toBe(2024);
  });
});
