import type { UserRole } from "@/src/modules/identity/domain/auth-types";

/** The feedback categories the Stitch "Share Your Thoughts" screen offers, as a closed set. */
export type FeedbackCategory = "bug" | "feature" | "general" | "accuracy";

/**
 * A member's submitted feedback. Its identity is a surrogate `id`; `authorId` records who sent it,
 * so every submission is attributable even though it is private to the member
 * (`feedback-slice.md` §5).
 */
export type FeedbackSubmission = {
  id: string;
  authorId: string;
  category: FeedbackCategory;
  message: string;
  /** An optional contact address the member supplied; absent when they left the field blank. */
  contactEmail?: string;
  createdAt: string;
};

/**
 * The acting member, passed into feedback use cases as plain data. The module treats it as an
 * opaque actor; the app layer resolves it from the identity module.
 */
export type FeedbackActor = {
  id: string;
  roles: UserRole[];
};

/** The submit payload as received; `category` is optional and `email` may be blank. */
export type CreateFeedbackInput = {
  message: string;
  category?: FeedbackCategory;
  email?: string;
};

export type FeedbackRepository = {
  /** Persists a submission. Returns the stored record. */
  createSubmission(submission: FeedbackSubmission): Promise<FeedbackSubmission>;
};

export type FeedbackStore = {
  submissions: FeedbackSubmission[];
};
