import { NextRequest } from "next/server";

import { GET as readContentAudit } from "@/app/api/admin/content-audit/route";
import { resetContentAuditStoreForTesting } from "@/src/modules/audit/infrastructure/audit-store";
import type { ContentAuditRecord } from "@/src/modules/audit/domain/audit-types";
import { createContentItem, reviewContentItem } from "@/src/modules/content/application/content-service";
import { resetContentStoreForTesting } from "@/src/modules/content/infrastructure/content-store";
import { provisionUser } from "@/src/modules/identity/application/auth-service";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import type { UserRole } from "@/src/modules/identity/domain/auth-types";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";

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

async function provisionStaff(roles: UserRole[], phoneNumber = "01712345681") {
  return provisionUser({
    email: "member-" + phoneNumber + "@example.com",
    phoneNumber,
    displayName: "Audit Staff",
    password: "Okkhor2026",
    locale: "bn-BD",
    roles,
  });
}

describe("administrator content-audit route", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetContentStoreForTesting();
    resetContentAuditStoreForTesting();
  });

  it("rejects an unauthenticated read with 401", async () => {
    const response = await readContentAudit(auditRequest());
    const payload = (await response.json()) as ErrorPayload;

    expect(response.status).toBe(401);
    expect(payload.error.code).toBe("AUTH_UNAUTHORIZED");
  });

  it("forbids a scholar from reading the ledger (403)", async () => {
    const token = (await provisionStaff(["scholar"])).tokens.accessToken;
    const response = await readContentAudit(auditRequest(token));
    const payload = (await response.json()) as ErrorPayload;

    expect(response.status).toBe(403);
    expect(payload.error.code).toBe("AUDIT_FORBIDDEN");
  });

  it("returns the journal of publishing actions to an administrator", async () => {
    const admin = await provisionStaff(["admin"], "01712345682");
    const actor = { id: admin.user.id, roles: admin.user.roles };
    const item = await createContentItem(actor, {
      title: "Abrupt AMOC slowdown",
      abstract: "Pa/Th records from three cores.",
      summaryBn: "তিনটি কোর AMOC-এর আকস্মিক দুর্বলতা দেখায়।",
      sourceLanguage: "en",
      sourceUrl: "https://doi.org/10.1038/example",
      status: "submitted",
    });
    await reviewContentItem(actor, item.id, { status: "published", updatedAt: item.updatedAt });

    const response = await readContentAudit(auditRequest(admin.tokens.accessToken));
    const payload = (await response.json()) as AuditPayload;

    expect(response.status).toBe(200);
    expect(payload.entries.map((entry) => entry.action)).toContain("content_item.published");
    expect(payload.entries[0]).toMatchObject({ entityId: item.id, actorId: admin.user.id });
  });

  it("narrows the read to a single entity with the query filter", async () => {
    const admin = await provisionStaff(["admin"], "01712345683");
    const actor = { id: admin.user.id, roles: admin.user.roles };
    const item = await createContentItem(actor, {
      title: "Abrupt AMOC slowdown",
      abstract: "Pa/Th records from three cores.",
      summaryBn: "তিনটি কোর AMOC-এর আকস্মিক দুর্বলতা দেখায়।",
      sourceLanguage: "en",
      sourceUrl: "https://doi.org/10.1038/example",
      status: "submitted",
    });
    await reviewContentItem(actor, item.id, { status: "published", updatedAt: item.updatedAt });

    const response = await readContentAudit(
      auditRequest(admin.tokens.accessToken, `?entityType=content_item&entityId=${item.id}`),
    );
    const payload = (await response.json()) as AuditPayload;

    expect(response.status).toBe(200);
    expect(payload.entries.every((entry) => entry.entityId === item.id)).toBe(true);
  });
});
