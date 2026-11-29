import { beforeEach, describe, expect, it } from "vitest";

import {
  parseCreateFeedbackInput,
  submitFeedback,
} from "@/src/modules/feedback/application/feedback-service";
import { FeedbackError } from "@/src/modules/feedback/domain/feedback-errors";
import { createFeedbackSchema } from "@/src/modules/feedback/domain/feedback-schemas";
import type { FeedbackActor } from "@/src/modules/feedback/domain/feedback-types";
import {
  getFeedbackStore,
  getMemoryFeedbackRepository,
  resetFeedbackStoreForTesting,
} from "@/src/modules/feedback/infrastructure/feedback-store";

const member: FeedbackActor = { id: "u-member", roles: ["learner"] };
const other: FeedbackActor = { id: "u-other", roles: ["scholar"] };

describe("feedback domain rules", () => {
  it("defaults the category to general when none is chosen", () => {
    expect(createFeedbackSchema.parse({ message: "A note" })).toEqual({
      category: "general",
      message: "A note",
    });
  });

  it("requires a non-empty message", () => {
    expect(() => createFeedbackSchema.parse({ message: "" })).toThrow();
    expect(() => createFeedbackSchema.parse({ message: "   " })).toThrow();
  });

  it("accepts only the four categories", () => {
    expect(createFeedbackSchema.parse({ category: "bug", message: "x" }).category).toBe("bug");
    expect(createFeedbackSchema.parse({ category: "accuracy", message: "x" }).category).toBe("accuracy");
    expect(() => createFeedbackSchema.parse({ category: "praise", message: "x" })).toThrow();
  });

  it("caps the message length", () => {
    expect(createFeedbackSchema.parse({ message: "x".repeat(5000) }).message).toHaveLength(5000);
    expect(() => createFeedbackSchema.parse({ message: "x".repeat(5001) })).toThrow();
  });

  it("treats a blank email as absent and validates a present one", () => {
    expect(createFeedbackSchema.parse({ message: "x", email: "" }).email).toBeUndefined();
    expect(createFeedbackSchema.parse({ message: "x", email: "scholar@example.ok" }).email).toBe(
      "scholar@example.ok",
    );
    expect(() => createFeedbackSchema.parse({ message: "x", email: "not-an-email" })).toThrow();
  });

  it("strips unknown keys", () => {
    expect(createFeedbackSchema.parse({ message: "x", unexpected: true })).toEqual({
      category: "general",
      message: "x",
    });
  });

  it("converts a schema failure into a 400 FEEDBACK_VALIDATION_FAILED", () => {
    expect(() => parseCreateFeedbackInput({ message: "" })).toThrow(FeedbackError);
    expect(() => parseCreateFeedbackInput({ message: "" })).toThrow(
      expect.objectContaining({ code: "FEEDBACK_VALIDATION_FAILED", status: 400 }),
    );
  });
});

describe("feedback service", () => {
  beforeEach(() => {
    resetFeedbackStoreForTesting();
  });

  it("stamps a submission with its author, a fresh id, and the submit time", async () => {
    const before = Date.now();
    const submission = await submitFeedback(member, { message: "The archive search is great." });
    const after = Date.now();

    expect(submission.authorId).toBe(member.id);
    expect(submission.category).toBe("general");
    expect(submission.message).toBe("The archive search is great.");
    expect(submission.id).toHaveLength(36);
    expect(new Date(submission.createdAt).getTime()).toBeGreaterThanOrEqual(before);
    expect(new Date(submission.createdAt).getTime()).toBeLessThanOrEqual(after);
  });

  it("honours the chosen category and the optional contact email", async () => {
    const submission = await submitFeedback(member, {
      category: "bug",
      message: "Export fails on large charts.",
      email: "scholar@example.ok",
    });

    expect(submission.category).toBe("bug");
    expect(submission.contactEmail).toBe("scholar@example.ok");
  });

  it("leaves contactEmail absent when none is supplied", async () => {
    const submission = await submitFeedback(member, { message: "No email here." });

    expect(submission.contactEmail).toBeUndefined();
  });

  it("rejects an empty message with 400", async () => {
    await expect(submitFeedback(member, { message: "  " })).rejects.toMatchObject({
      code: "FEEDBACK_VALIDATION_FAILED",
      status: 400,
    });
  });

  it("appends each submission rather than overwriting the previous one", async () => {
    await submitFeedback(member, { message: "First" });
    await submitFeedback(other, { message: "Second" });

    const stored = getFeedbackStore().submissions;

    expect(stored).toHaveLength(2);
    expect(stored.map((entry) => entry.message)).toEqual(["First", "Second"]);
    expect(stored.map((entry) => entry.authorId)).toEqual([member.id, other.id]);
  });
});

describe("feedback memory repository", () => {
  beforeEach(() => {
    resetFeedbackStoreForTesting();
  });

  it("persists a submission and returns it", async () => {
    const repository = getMemoryFeedbackRepository();

    const submission = {
      id: "f-1",
      authorId: "u-1",
      category: "feature" as const,
      message: "Add Bangla keyboard search.",
      createdAt: "2026-01-01T00:00:00.000Z",
    };

    const stored = await repository.createSubmission(submission);

    expect(stored).toEqual(submission);
    expect(getFeedbackStore().submissions).toEqual([submission]);
  });
});
