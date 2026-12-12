import { vi } from "vitest";

import { grantUserRole, provisionUser, revokeUserRole } from "@/src/modules/identity/application/auth-service";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import { getAuthStore, resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import {
  createMyApplication,
  decideApplication,
  getApplicationForReview,
  getMyApplication,
  listApplicationsForReview,
  saveMyApplication,
} from "@/src/modules/verification/application/verification-service";
import { canReview } from "@/src/modules/verification/domain/verification-authorization";
import { VerificationError } from "@/src/modules/verification/domain/verification-errors";
import { decideVerificationSchema, saveVerificationSchema } from "@/src/modules/verification/domain/verification-schemas";
import { canApplicantEdit, canReviewStatus } from "@/src/modules/verification/domain/verification-state";
import type { VerificationActor } from "@/src/modules/verification/domain/verification-types";
import {
  getMemoryVerificationRepository,
  resetVerificationStoreForTesting,
} from "@/src/modules/verification/infrastructure/verification-store";
import type { AccessClaims, MemberRole, StaffTier } from "@/src/modules/identity/domain/auth-types";
import type { StaffScope } from "@/src/modules/identity/domain/staff-scopes";

function memberClaims(sub: string, roles: MemberRole[]): AccessClaims {
  return { sub, sessionId: `s-${sub}`, emailVerified: true, aud: "member", roles, type: "access" };
}

function staffClaims(sub: string, staffTier: StaffTier, scopes: StaffScope[]): AccessClaims {
  return { sub, sessionId: `s-${sub}`, emailVerified: true, aud: "staff", staffTier, scopes, type: "access" };
}

const applicant: VerificationActor = {
  id: "u-applicant",
  roles: ["learner"],
  claims: memberClaims("u-applicant", ["learner"]),
};
const admin: VerificationActor = {
  id: "u-admin",
  roles: [],
  claims: staffClaims("u-admin", "admin", ["scholar-review"]),
};
const scholar: VerificationActor = {
  id: "u-scholar",
  roles: ["scholar"],
  claims: memberClaims("u-scholar", ["scholar"]),
};

const COMPLETE_INPUT = {
  displayName: "Dr. Nadia Islam",
  degrees: [{ degreeType: "PhD", institution: "University of Dhaka", year: "2018" }],
  affiliations: [{ role: "Associate Professor", organization: "CRMH", since: "2021" }],
  portfolio: "Archive Cities of the Bay (2024)",
  specializations: ["history of science"],
  languages: ["bn", "en"],
};

async function seedSubmittedApplication() {
  const created = await createMyApplication(applicant, COMPLETE_INPUT);
  return saveMyApplication(applicant, { status: "submitted", updatedAt: created.updatedAt });
}

describe("verification domain rules", () => {
  it("validates the save payload and rejects an unknown status", () => {
    expect(saveVerificationSchema.parse({})).toEqual({});
    expect(saveVerificationSchema.parse({ displayName: "  A  " }).displayName).toBe("A");
    expect(() => saveVerificationSchema.parse({ status: "approved" })).toThrow();
    expect(() => saveVerificationSchema.parse({ displayName: "" })).toThrow();
  });

  it("requires a decision status", () => {
    expect(decideVerificationSchema.parse({ status: "approved" }).status).toBe("approved");
    expect(() => decideVerificationSchema.parse({ status: "draft" })).toThrow();
  });

  it("permits applicant edits only for draft and rejected applications", () => {
    expect(canApplicantEdit("draft")).toBe(true);
    expect(canApplicantEdit("rejected")).toBe(true);
    expect(canApplicantEdit("submitted")).toBe(false);
    expect(canApplicantEdit("approved")).toBe(false);
  });

  it("permits review only for submitted applications", () => {
    expect(canReviewStatus("submitted")).toBe(true);
    expect(canReviewStatus("draft")).toBe(false);
    expect(canReviewStatus("approved")).toBe(false);
    expect(canReviewStatus("rejected")).toBe(false);
  });

  it("grants review rights by scope, not by role", () => {
    expect(canReview(staffClaims("u-admin", "admin", ["scholar-review"]))).toBe(true);
    expect(canReview(staffClaims("u-owner", "owner", []))).toBe(true);
    expect(canReview(staffClaims("u-other", "admin", ["content-review"]))).toBe(false);
    expect(canReview(memberClaims("u-scholar", ["scholar"]))).toBe(false);
  });
});

describe("verification service", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetVerificationStoreForTesting();
  });

  it("creates a draft application for the caller", async () => {
    const application = await createMyApplication(applicant, { displayName: "Dr. Nadia Islam" });

    expect(application).toMatchObject({ applicantId: "u-applicant", status: "draft", displayName: "Dr. Nadia Islam" });
    expect(application.degrees).toEqual([]);
    expect(application.submittedAt).toBeUndefined();
    expect(await getMyApplication(applicant)).toMatchObject({ id: application.id });
    expect(
      await getMyApplication({
        id: "someone-else",
        roles: ["learner"],
        claims: memberClaims("someone-else", ["learner"]),
      }),
    ).toBeUndefined();
  });

  it("rejects a second application for the same user", async () => {
    await createMyApplication(applicant, { displayName: "First" });

    await expect(createMyApplication(applicant, { displayName: "Second" })).rejects.toMatchObject({
      code: "VERIFICATION_CONFLICT",
      status: 409,
    });
  });

  it("returns 404 when saving without an application", async () => {
    await expect(saveMyApplication(applicant, { displayName: "x" })).rejects.toMatchObject({
      code: "VERIFICATION_APPLICATION_NOT_FOUND",
      status: 404,
    });
  });

  it("edits a draft in place", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });

    try {
      vi.setSystemTime(new Date("2026-05-01T00:00:00.000Z"));
      const created = await createMyApplication(applicant, { displayName: "Draft name" });

      vi.setSystemTime(new Date("2026-05-01T00:00:10.000Z"));
      const updated = await saveMyApplication(applicant, {
        portfolio: "New portfolio",
        updatedAt: created.updatedAt,
      });

      expect(updated).toMatchObject({ status: "draft", displayName: "Draft name", portfolio: "New portfolio" });
      expect(updated.updatedAt).not.toBe(created.updatedAt);
    } finally {
      vi.useRealTimers();
    }
  });

  it("submits a complete draft and stamps submittedAt", async () => {
    const created = await createMyApplication(applicant, COMPLETE_INPUT);
    const submitted = await saveMyApplication(applicant, { status: "submitted", updatedAt: created.updatedAt });

    expect(submitted.status).toBe("submitted");
    expect(submitted.submittedAt).toBeTruthy();
  });

  it("refuses an incomplete submission", async () => {
    const created = await createMyApplication(applicant, { displayName: "No evidence yet" });

    await expect(
      saveMyApplication(applicant, { status: "submitted", updatedAt: created.updatedAt }),
    ).rejects.toMatchObject({ code: "VERIFICATION_VALIDATION_FAILED", status: 400 });
  });

  it("freezes a submitted application to the applicant", async () => {
    const submitted = await seedSubmittedApplication();

    await expect(
      saveMyApplication(applicant, { displayName: "Changed", updatedAt: submitted.updatedAt }),
    ).rejects.toMatchObject({ code: "VERIFICATION_CONFLICT", status: 409 });
  });

  it("rejects a stale applicant write", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });

    try {
      vi.setSystemTime(new Date("2026-05-01T00:00:00.000Z"));
      const created = await createMyApplication(applicant, { displayName: "First" });

      vi.setSystemTime(new Date("2026-05-01T00:00:10.000Z"));
      await saveMyApplication(applicant, { displayName: "Second", updatedAt: created.updatedAt });

      vi.setSystemTime(new Date("2026-05-01T00:00:20.000Z"));
      await expect(
        saveMyApplication(applicant, { displayName: "Stale", updatedAt: created.updatedAt }),
      ).rejects.toMatchObject({ code: "VERIFICATION_CONFLICT", status: 409 });
    } finally {
      vi.useRealTimers();
    }
  });

  it("allows a rejected application to be edited and resubmitted, clearing the prior review", async () => {
    const submitted = await seedSubmittedApplication();
    const rejected = await decideApplication(admin, submitted.id, {
      status: "rejected",
      reviewNote: "Add more evidence.",
      updatedAt: submitted.updatedAt,
    });

    expect(rejected.reviewNote).toBe("Add more evidence.");

    const resubmitted = await saveMyApplication(applicant, { status: "submitted", updatedAt: rejected.updatedAt });

    expect(resubmitted.status).toBe("submitted");
    expect(resubmitted.reviewNote).toBeUndefined();
    expect(resubmitted.reviewedBy).toBeUndefined();
  });

  it("shows drafts to the applicant", async () => {
    await createMyApplication(applicant, { displayName: "Draft name" });

    expect(await getMyApplication(applicant)).toMatchObject({ status: "draft" });
  });
});

describe("verification review service", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetVerificationStoreForTesting();
  });

  it("forbids non-admins from listing or deciding", async () => {
    await seedSubmittedApplication();

    await expect(listApplicationsForReview(scholar)).rejects.toMatchObject({
      code: "VERIFICATION_FORBIDDEN",
      status: 403,
    });
    await expect(getApplicationForReview(scholar, "any")).rejects.toBeInstanceOf(VerificationError);
  });

  it("lists submitted applications for an admin and filters by status", async () => {
    await createMyApplication(applicant, { displayName: "Draft name" });

    expect(await listApplicationsForReview(admin, "submitted")).toHaveLength(0);
    expect(await listApplicationsForReview(admin, "draft")).toHaveLength(1);
    await expect(listApplicationsForReview(admin, "bogus")).rejects.toMatchObject({
      code: "VERIFICATION_VALIDATION_FAILED",
      status: 400,
    });
  });

  it("returns 404 for an unknown application", async () => {
    await expect(decideApplication(admin, "missing", { status: "approved" })).rejects.toMatchObject({
      code: "VERIFICATION_APPLICATION_NOT_FOUND",
      status: 404,
    });
  });

  it("refuses to decide an application that is not submitted", async () => {
    const created = await createMyApplication(applicant, COMPLETE_INPUT);

    await expect(
      decideApplication(admin, created.id, { status: "approved", updatedAt: created.updatedAt }),
    ).rejects.toMatchObject({ code: "VERIFICATION_CONFLICT", status: 409 });
  });

  it("approves a submitted application and stamps the reviewer", async () => {
    const submitted = await seedSubmittedApplication();
    const approved = await decideApplication(admin, submitted.id, {
      status: "approved",
      reviewNote: "Welcome aboard.",
      updatedAt: submitted.updatedAt,
    });

    expect(approved).toMatchObject({
      status: "approved",
      reviewedBy: "u-admin",
      reviewNote: "Welcome aboard.",
    });
    expect(approved.reviewedAt).toBeTruthy();
  });

  it("replays a committed approval idempotently and still blocks a contradictory re-decision", async () => {
    const submitted = await seedSubmittedApplication();
    const approved = await decideApplication(admin, submitted.id, {
      status: "approved",
      updatedAt: submitted.updatedAt,
    });

    // A replayed approval — e.g. retried after the `scholar` grant failed — is a no-op returning
    // the committed application, so the composition root can re-drive the grant.
    const replayed = await decideApplication(admin, submitted.id, { status: "approved" });
    expect(replayed).toMatchObject({ id: approved.id, status: "approved", reviewedBy: "u-admin" });

    // A contradictory re-decision is still a conflict.
    await expect(
      decideApplication(admin, submitted.id, { status: "rejected" }),
    ).rejects.toMatchObject({ code: "VERIFICATION_CONFLICT", status: 409 });
  });
});

async function registeredUser(roles: ("learner" | "scholar" | "admin" | "super_admin")[]) {
  const result = await provisionUser({
    email: "member-01712345678@example.com",
    phoneNumber: "01712345678",
    displayName: "Applicant",
    password: "Okkhor2026",
    locale: "bn-BD",
    roles,
  });

  return result.user;
}

describe("grantUserRole", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
  });

  it("forbids a non-admin actor", async () => {
    const user = await registeredUser(["learner"]);

    await expect(
      grantUserRole(
        { id: "u-x", roles: ["scholar"], claims: memberClaims("u-x", ["scholar"]) },
        user.id,
        "scholar",
      ),
    ).rejects.toMatchObject({ code: "AUTH_FORBIDDEN", status: 403 });
    await expect(
      grantUserRole(
        { id: "u-x", roles: ["scholar"], claims: memberClaims("u-x", ["scholar"]) },
        user.id,
        "scholar",
      ),
    ).rejects.toBeInstanceOf(AuthError);
  });

  it("adds the role for an admin and is idempotent", async () => {
    const user = await registeredUser(["learner"]);

    const granted = await grantUserRole(admin, user.id, "scholar");

    expect(granted.roles).toContain("scholar");
    expect(granted.roles).toContain("learner");

    const again = await grantUserRole(admin, user.id, "scholar");

    expect(again.roles.filter((role) => role === "scholar")).toHaveLength(1);
  });

  it("records an attributable audit row for an effective grant", async () => {
    const user = await registeredUser(["learner"]);

    await grantUserRole(admin, user.id, "scholar");

    const grants = getAuthStore().adminAudit.filter((entry) => entry.event === "role_granted");
    expect(grants).toHaveLength(1);
    expect(grants[0].userId).toBe(admin.id);
    expect(grants[0].metadata).toMatchObject({ targetUserId: user.id, role: "scholar" });
  });

  it("does not audit a no-op grant of a role the user already holds", async () => {
    const user = await registeredUser(["scholar"]);

    await grantUserRole(admin, user.id, "scholar");

    expect(getAuthStore().adminAudit.filter((entry) => entry.event === "role_granted")).toHaveLength(0);
  });

  it("forbids a staff admin from granting the administrator role", async () => {
    const user = await registeredUser(["learner"]);

    await expect(grantUserRole(admin, user.id, "admin")).rejects.toMatchObject({
      code: "AUTH_FORBIDDEN",
      status: 403,
    });
  });

  it("lets a super admin grant admin, and grants admin alongside super_admin", async () => {
    const user = await registeredUser(["learner"]);
    const superAdmin: VerificationActor = {
      id: "u-root",
      roles: [],
      claims: staffClaims("u-root", "owner", []),
    };

    const grantedAdmin = await grantUserRole(superAdmin, user.id, "admin");
    expect(grantedAdmin.roles).toContain("admin");

    const grantedRoot = await grantUserRole(superAdmin, user.id, "super_admin");
    expect(grantedRoot.roles).toContain("super_admin");
    expect(grantedRoot.roles).toContain("admin");
  });
});

describe("revokeUserRole", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
  });

  it("records an attributable audit row for an effective revocation", async () => {
    const user = await registeredUser(["learner", "scholar"]);

    await revokeUserRole(admin, user.id, "scholar");

    const revokes = getAuthStore().adminAudit.filter((entry) => entry.event === "role_revoked");
    expect(revokes).toHaveLength(1);
    expect(revokes[0].userId).toBe(admin.id);
    expect(revokes[0].metadata).toMatchObject({ targetUserId: user.id, role: "scholar" });
  });

  it("forbids a staff admin from revoking the administrator role", async () => {
    const user = await registeredUser(["learner", "admin"]);

    await expect(revokeUserRole(admin, user.id, "admin")).rejects.toMatchObject({
      code: "AUTH_FORBIDDEN",
      status: 403,
    });
  });

  it("drops super_admin when a super admin revokes admin", async () => {
    const user = await registeredUser(["learner", "admin", "super_admin"]);
    const superAdmin: VerificationActor = {
      id: "u-root",
      roles: [],
      claims: staffClaims("u-root", "owner", []),
    };

    const revoked = await revokeUserRole(superAdmin, user.id, "admin");

    expect(revoked.roles).not.toContain("admin");
    expect(revoked.roles).not.toContain("super_admin");
    expect(revoked.roles).toContain("learner");
  });
});

describe("verification memory repository", () => {
  beforeEach(() => {
    resetVerificationStoreForTesting();
  });

  it("enforces the conditional write", async () => {
    const created = await createMyApplication(applicant, { displayName: "Draft name" });
    const repository = getMemoryVerificationRepository();

    expect(await repository.updateIfUnchanged({ ...created, displayName: "Nope" }, "stale-token")).toBe(false);

    const written = await repository.updateIfUnchanged(
      { ...created, displayName: "Fresh" },
      created.updatedAt,
    );

    expect(written).toBe(true);
    expect(await repository.getByApplicantId("u-applicant")).toMatchObject({ displayName: "Fresh" });
  });
});
