import type { AccessClaims, UserRole } from "@/src/modules/identity/domain/auth-types";
import type { OutboxEventInput } from "@/src/modules/platform/domain/outbox-event";

export type VerificationStatus = "draft" | "submitted" | "approved" | "rejected";

/** A single academic credential. Evidence is a link, never a binary upload in this slice. */
export type VerificationDegree = {
  degreeType: string;
  institution: string;
  year: string;
  evidenceUrl?: string;
};

/** A single professional affiliation, present or historical. */
export type VerificationAffiliation = {
  role: string;
  organization: string;
  since: string;
  evidenceUrl?: string;
};

/**
 * A scholar-verification application. One per user (`UNIQUE(applicant_id)`); a rejected
 * application is edited in place and resubmitted, which clears the previous review.
 */
export type ScholarVerification = {
  id: string;
  applicantId: string;
  status: VerificationStatus;
  displayName: string;
  degrees: VerificationDegree[];
  affiliations: VerificationAffiliation[];
  portfolio: string;
  specializations: string[];
  languages: string[];
  reviewNote?: string;
  reviewedBy?: string;
  submittedAt?: string;
  reviewedAt?: string;
  createdAt: string;
  updatedAt: string;
};

/**
 * The acting user, passed into verification use cases as plain data. `claims` is the authorization
 * source for every predicate in this module; `roles` is retained until Task 17 retires it.
 */
export type VerificationActor = {
  id: string;
  roles: UserRole[];
  claims: AccessClaims;
};

/** The applicant-editable fields, plus an optional `status` to save-as-draft or submit. */
export type SaveVerificationInput = {
  displayName?: string;
  degrees?: VerificationDegree[];
  affiliations?: VerificationAffiliation[];
  portfolio?: string;
  specializations?: string[];
  languages?: string[];
  status?: "draft" | "submitted";
  /** The value the client last read; used for the optimistic-concurrency check. */
  updatedAt?: string;
};

/** An administrator's decision. */
export type DecideVerificationInput = {
  status: "approved" | "rejected";
  reviewNote?: string;
  updatedAt?: string;
};

/** A verification status with how many applications hold it (audit D7). */
export type VerificationStatusCount = {
  status: VerificationStatus;
  count: number;
};

export type VerificationRepository = {
  getByApplicantId(applicantId: string): Promise<ScholarVerification | undefined>;
  getById(id: string): Promise<ScholarVerification | undefined>;
  /** The review queue; `undefined` status returns every application, newest-edited first. */
  listByStatus(status?: VerificationStatus): Promise<ScholarVerification[]>;
  /**
   * How many applications hold each status — a `COUNT(*) … GROUP BY status`. The console renders its
   * tally from this rather than materialising the review queue to count in memory (audit D7).
   */
  countByStatus(): Promise<VerificationStatusCount[]>;
  create(verification: ScholarVerification): Promise<void>;
  /**
   * Writes the application only if the stored `updated_at` still equals `expectedUpdatedAt`.
   * Returns `false` when another writer changed the row first. When supplied, `event` is appended to
   * the outbox **inside the same transaction**, and only when the write actually lands — so a lost
   * optimistic-concurrency race never queues a notification for a decision that did not happen
   * (transactional outbox).
   */
  updateIfUnchanged(
    verification: ScholarVerification,
    expectedUpdatedAt: string,
    event?: OutboxEventInput,
  ): Promise<boolean>;
};

export type VerificationStore = {
  verifications: Map<string, ScholarVerification>;
};
