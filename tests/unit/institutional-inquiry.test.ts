import { beforeEach, describe, expect, it } from "vitest";

import {
  parseCreateInstitutionalInquiryInput,
  submitInstitutionalInquiry,
} from "@/src/modules/institutional-inquiry/application/institutional-inquiry-service";
import { InstitutionalInquiryError } from "@/src/modules/institutional-inquiry/domain/institutional-inquiry-errors";
import { createInstitutionalInquirySchema } from "@/src/modules/institutional-inquiry/domain/institutional-inquiry-schemas";
import {
  getInstitutionalInquiryStore,
  getMemoryInstitutionalInquiryRepository,
  resetInstitutionalInquiryStoreForTesting,
} from "@/src/modules/institutional-inquiry/infrastructure/institutional-inquiry-store";

describe("institutional inquiry domain rules", () => {
  it("requires a valid institutional email", () => {
    expect(() => createInstitutionalInquirySchema.parse({})).toThrow();
    expect(() => createInstitutionalInquirySchema.parse({ email: "" })).toThrow();
    expect(() => createInstitutionalInquirySchema.parse({ email: "not-an-email" })).toThrow();
  });

  it("trims and lowercases the email so it satisfies the storage check", () => {
    expect(
      createInstitutionalInquirySchema.parse({ email: "  Chair@University.edu  " }),
    ).toEqual({ email: "chair@university.edu" });
  });

  it("caps the email length at 254 characters", () => {
    const atLimit = `${"a".repeat(249)}@x.co`; // 254 characters
    const overLimit = `${"a".repeat(250)}@x.co`; // 255 characters
    expect(createInstitutionalInquirySchema.parse({ email: atLimit }).email).toHaveLength(254);
    expect(() => createInstitutionalInquirySchema.parse({ email: overLimit })).toThrow();
  });

  it("strips unknown keys", () => {
    expect(createInstitutionalInquirySchema.parse({ email: "a@b.co", unexpected: true })).toEqual({
      email: "a@b.co",
    });
  });

  it("converts a schema failure into a 400 INSTITUTIONAL_INQUIRY_VALIDATION_FAILED", () => {
    expect(() => parseCreateInstitutionalInquiryInput({ email: "nope" })).toThrow(
      InstitutionalInquiryError,
    );
    expect(() => parseCreateInstitutionalInquiryInput({ email: "nope" })).toThrow(
      expect.objectContaining({ code: "INSTITUTIONAL_INQUIRY_VALIDATION_FAILED", status: 400 }),
    );
  });
});

describe("institutional inquiry service", () => {
  beforeEach(() => {
    resetInstitutionalInquiryStoreForTesting();
  });

  it("stamps an inquiry with a fresh id and the submit time", async () => {
    const before = Date.now();
    const inquiry = await submitInstitutionalInquiry({ email: "Chair@University.edu" });
    const after = Date.now();

    expect(inquiry.email).toBe("chair@university.edu");
    expect(inquiry.id).toHaveLength(36);
    expect(new Date(inquiry.createdAt).getTime()).toBeGreaterThanOrEqual(before);
    expect(new Date(inquiry.createdAt).getTime()).toBeLessThanOrEqual(after);
  });

  it("rejects an invalid email with 400", async () => {
    await expect(submitInstitutionalInquiry({ email: "bad" })).rejects.toMatchObject({
      code: "INSTITUTIONAL_INQUIRY_VALIDATION_FAILED",
      status: 400,
    });
  });

  it("appends each inquiry rather than overwriting the previous one", async () => {
    await submitInstitutionalInquiry({ email: "first@university.edu" });
    await submitInstitutionalInquiry({ email: "second@university.edu" });

    const stored = getInstitutionalInquiryStore().inquiries;

    expect(stored).toHaveLength(2);
    expect(stored.map((entry) => entry.email)).toEqual([
      "first@university.edu",
      "second@university.edu",
    ]);
  });
});

describe("institutional inquiry memory repository", () => {
  beforeEach(() => {
    resetInstitutionalInquiryStoreForTesting();
  });

  it("persists an inquiry and returns it", async () => {
    const repository = getMemoryInstitutionalInquiryRepository();

    const inquiry = {
      id: "ii-1",
      email: "dean@university.edu",
      createdAt: "2026-01-01T00:00:00.000Z",
    };

    const stored = await repository.createInquiry(inquiry);

    expect(stored).toEqual(inquiry);
    expect(getInstitutionalInquiryStore().inquiries).toEqual([inquiry]);
  });
});
