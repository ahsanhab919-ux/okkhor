import { NextRequest } from "next/server";

import { GET as readContentAudit } from "@/app/api/admin/content-audit/route";
import { resetContentAuditStoreForTesting } from "@/src/modules/audit/infrastructure/audit-store";
import type { ContentAuditRecord } from "@/src/modules/audit/domain/audit-types";
import { createContentItem, reviewContentItem } from "@/src/modules/content/application/content-service";
import { resetContentStoreForTesting } from "@/src/modules/content/infrastructure/content-store";
import {
  provisionUser,
  refreshUserSession,
} from "@/src/modules/identity/application/auth-service";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { hashDeviceId } from "@/src/modules/identity/domain/auth-devices";
import type {
  MemberAccessClaims,
  StaffAccessClaims,
  UserRole,
} from "@/src/modules/identity/domain/auth-types";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import {
  getStaffScopeRepository,
  resetStaffScopeRepositoryForTesting,
} from "@/src/modules/identity/infrastructure/staff-scope-repository";

const AUDIT = "http://localhost/api/admin/content-audit";

type AuditPayload = {
  entries: ContentAuditRecord[];
};

type ErrorPayload = {
  error: { code: string };
};

function auditRequest(token?: string, query = "") {
  const request = new NextRequest(`${AUDIT}${query}`);

  if (token) {
    request.cookies.set(ACCESS_TOKEN_COOKIE, token);
  }

  return request;
}

/** A member-scholar's access claims for a direct-service `ContentAuthor` (D5: `claims` is the source). */
function memberClaims(sub: string, roles: MemberAccessClaims["roles"]): MemberAccessClaims {
  return {
    sub,
    sessionId: "session-" + sub,
    aud: "member",
    roles,
    emailVerified: true,
    type: "access",
  };
}

/** A staff reviewer's claims: the `content-review` scope is what `canReviewContent` reads (D5). */
function staffClaims(sub: string): StaffAccessClaims {
  return {
    sub,
    sessionId: "session-" + sub,
    aud: "staff",
    staffTier: "admin",
    scopes: ["content-review"],
    emailVerified: true,
    type: "access",
  };
}

/** A member-scholar who authors the item the audit trail is about. */
async function registerScholar(phoneNumber = "01712345681") {
  return provisionUser({
    email: "member-" + phoneNumber + "@example.com",
    phoneNumber,
    displayName: "Field Scholar",
    password: "Okkhor2026",
    locale: "bn-BD",
    roles: ["scholar"],
  });
}

/**
 * A staff administrator. D5: only staff hold the `content-review` scope, so only staff may publish;
 * the audit reader is this same principal (the `actorId` assertion is its id). `roles` still carries
 * `admin` because `listContentAudit` reads the role. The scope is seeded after the first mint and
 * the session re-minted so the claim carries it.
 */
async function registerStaff(phoneNumber: string, roles: UserRole[] = []) {
  const grant = await provisionUser({
    email: "staff-" + phoneNumber + "@example.com",
    phoneNumber,
    displayName: "Audit Staff",
    password: "Okkhor2026",
    locale: "bn-BD",
    roles,
    accountKind: "staff",
    staffTier: "admin",
  });

  await getStaffScopeRepository().grantScope({
    userId: grant.user.id,
    scope: "content-review",
    grantedBy: grant.user.id,
  });
  // The audit read is `hasScope(claims, "audit-viewer")` (Task 15); publishing is `content-review`.
  await getStaffScopeRepository().grantScope({
    userId: grant.user.id,
    scope: "audit-viewer",
    grantedBy: grant.user.id,
  });

  return refreshUserSession(grant.tokens.refreshToken, {
    deviceHash: hashDeviceId(grant.deviceToken!),
  });
}

describe("administrator content-audit route", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetContentStoreForTesting();
    resetContentAuditStoreForTesting();
    resetStaffScopeRepositoryForTesting();
  });

  it("rejects an unauthenticated read with 401", async () => {
    const response = await readContentAudit(auditRequest());
    const payload = (await response.json()) as ErrorPayload;

    expect(response.status).toBe(401);
    expect(payload.error.code).toBe("AUTH_UNAUTHORIZED");
  });

  it("forbids a scholar from reading the ledger (403)", async () => {
    const token = (await registerScholar()).tokens.accessToken;
    const response = await readContentAudit(auditRequest(token));
    const payload = (await response.json()) as ErrorPayload;

    expect(response.status).toBe(403);
    expect(payload.error.code).toBe("AUDIT_FORBIDDEN");
  });

  it("returns the journal of publishing actions to an administrator", async () => {
    const reviewer = await registerStaff("01712345682", ["admin"]);
    const author = await registerScholar("01712345684");
    const item = await createContentItem(
      {
        id: author.user.id,
        roles: author.user.roles,
        claims: memberClaims(author.user.id, author.user.roles),
      },
      {
        title: "Abrupt AMOC slowdown",
        abstract: "Pa/Th records from three cores.",
        summaryBn: "তিনটি কোর AMOC-এর আকস্মিক দুর্বলতা দেখায়।",
        sourceLanguage: "en",
        sourceUrl: "https://doi.org/10.1038/example",
        status: "submitted",
      },
    );
    await reviewContentItem(
      { id: reviewer.user.id, roles: reviewer.user.roles, claims: staffClaims(reviewer.user.id) },
      item.id,
      { status: "published", updatedAt: item.updatedAt },
    );

    const response = await readContentAudit(auditRequest(reviewer.tokens.accessToken));
    const payload = (await response.json()) as AuditPayload;

    expect(response.status).toBe(200);
    expect(payload.entries.map((entry) => entry.action)).toContain("content_item.published");
    expect(payload.entries[0]).toMatchObject({ entityId: item.id, actorId: reviewer.user.id });
  });

  it("narrows the read to a single entity with the query filter", async () => {
    const reviewer = await registerStaff("01712345683", ["admin"]);
    const author = await registerScholar("01712345685");
    const item = await createContentItem(
      {
        id: author.user.id,
        roles: author.user.roles,
        claims: memberClaims(author.user.id, author.user.roles),
      },
      {
        title: "Abrupt AMOC slowdown",
        abstract: "Pa/Th records from three cores.",
        summaryBn: "তিনটি কোর AMOC-এর আকস্মিক দুর্বলতা দেখায়।",
        sourceLanguage: "en",
        sourceUrl: "https://doi.org/10.1038/example",
        status: "submitted",
      },
    );
    await reviewContentItem(
      { id: reviewer.user.id, roles: reviewer.user.roles, claims: staffClaims(reviewer.user.id) },
      item.id,
      { status: "published", updatedAt: item.updatedAt },
    );

    const response = await readContentAudit(
      auditRequest(reviewer.tokens.accessToken, `?entityType=content_item&entityId=${item.id}`),
    );
    const payload = (await response.json()) as AuditPayload;

    expect(response.status).toBe(200);
    expect(payload.entries.every((entry) => entry.entityId === item.id)).toBe(true);
  });
});
