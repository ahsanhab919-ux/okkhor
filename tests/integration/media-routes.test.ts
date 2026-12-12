import { NextRequest } from "next/server";

import { provisionUser, refreshUserSession } from "@/src/modules/identity/application/auth-service";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { hashDeviceId } from "@/src/modules/identity/domain/auth-devices";
import type { UserRole } from "@/src/modules/identity/domain/auth-types";
import type { StaffScope } from "@/src/modules/identity/domain/staff-scopes";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import {
  getStaffScopeRepository,
  resetStaffScopeRepositoryForTesting,
} from "@/src/modules/identity/infrastructure/staff-scope-repository";
import { getMemoryObjectStore, resetMemoryObjectStoreForTesting } from "@/src/modules/media/infrastructure/memory-object-store";
import { resetMediaRepositoryForTesting } from "@/src/modules/media/infrastructure/media-repository";

import { PATCH as updateAssetRoute } from "@/app/api/media/assets/[id]/route";
import { POST as completeAssetRoute } from "@/app/api/media/assets/[id]/complete/route";
import { POST as reissueUploadRoute } from "@/app/api/media/assets/[id]/upload-url/route";
import { GET as listBatchesRoute, POST as createBatchRoute } from "@/app/api/media/batches/route";
import { GET as getBatchRoute, PATCH as decideBatchRoute } from "@/app/api/media/batches/[id]/route";

const BASE = "http://localhost/api/media/batches";

type CreatePayload = {
  batch: { id: string; status: string; updatedAt: string; label: string };
  assets: { id: string; objectKey: string; status: string; kind: string; tags: string[] }[];
  uploads: { assetId: string; uploadUrl: string }[];
};

type ErrorPayload = {
  error: { code: string };
};

function jsonRequest(method: string, body?: unknown, token?: string, url: string = BASE) {
  const request = new NextRequest(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  if (token) {
    request.cookies.set(ACCESS_TOKEN_COOKIE, token);
  }

  return request;
}

function context(id: string) {
  return { params: Promise.resolve({ id }) };
}

async function accessTokenFor(roles: UserRole[], phoneNumber = "01712345678") {
  const result = await provisionUser({
    email: "member-" + (phoneNumber) + "@example.com",
    phoneNumber,
    displayName: "Ingestion Operator",
    password: "Okkhor2026",
    locale: "bn-BD",
    roles,
  });

  return result.tokens.accessToken;
}

/**
 * A staff principal holding `scope` (spec §6.1). `provisionUser` mints the token before any grant
 * row exists, so the session is re-minted through `refreshUserSession` for the claim to carry the
 * scope that the media guards now read (`canManageMedia`).
 */
async function staffTokenWithScope(scope: StaffScope, phoneNumber: string) {
  const grant = await provisionUser({
    email: "staff-" + phoneNumber + "@example.com",
    phoneNumber,
    displayName: "Ingestion Operator",
    password: "Okkhor2026",
    locale: "bn-BD",
    roles: [],
    accountKind: "staff",
    staffTier: "admin",
  });

  await getStaffScopeRepository().grantScope({
    userId: grant.user.id,
    scope,
    grantedBy: grant.user.id,
  });

  const refreshed = await refreshUserSession(grant.tokens.refreshToken, {
    deviceHash: hashDeviceId(grant.deviceToken!),
  });

  return refreshed.tokens.accessToken;
}

/** Creates a one-file batch through the route and returns its payload. */
async function createBatch(token: string, filename = "clip.mp4") {
  const response = await createBatchRoute(
    jsonRequest("POST", { files: [{ filename, contentType: "video/mp4", sizeBytes: 1024 }] }, token),
  );

  return (await response.json()) as CreatePayload;
}

describe("media routes", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetStaffScopeRepositoryForTesting();
    resetMediaRepositoryForTesting();
    resetMemoryObjectStoreForTesting();
  });

  it("rejects unauthenticated reads with 401", async () => {
    const response = await listBatchesRoute(jsonRequest("GET", undefined));
    const payload = (await response.json()) as ErrorPayload;

    expect(response.status).toBe(401);
    expect(payload.error.code).toBe("AUTH_UNAUTHORIZED");
  });

  it("rejects a learner from creating a batch with 403", async () => {
    const token = await accessTokenFor(["learner"]);
    const response = await createBatchRoute(
      jsonRequest("POST", { files: [{ filename: "a.mp4", contentType: "video/mp4", sizeBytes: 1 }] }, token),
    );
    const payload = (await response.json()) as ErrorPayload;

    expect(response.status).toBe(403);
    expect(payload.error.code).toBe("MEDIA_FORBIDDEN");
  });

  it("creates a batch and issues a presigned ticket per file", async () => {
    const token = await staffTokenWithScope("media-manager", "01712345678");
    const response = await createBatchRoute(
      jsonRequest(
        "POST",
        {
          label: "Field footage",
          files: [
            { filename: "clip.mp4", contentType: "video/mp4", sizeBytes: 1024 },
            { filename: "paper.pdf", contentType: "application/pdf", sizeBytes: 2048 },
          ],
        },
        token,
      ),
    );
    const payload = (await response.json()) as CreatePayload;

    expect(response.status).toBe(201);
    expect(payload.batch).toMatchObject({ label: "Field footage", status: "draft" });
    expect(payload.assets.map((entry) => entry.kind)).toEqual(["video", "document"]);
    expect(payload.uploads).toHaveLength(2);
    expect(payload.uploads[0].uploadUrl.startsWith("memory://")).toBe(true);
  });

  it("rejects an invalid payload with 400", async () => {
    const token = await staffTokenWithScope("media-manager", "01712345678");
    const response = await createBatchRoute(jsonRequest("POST", { files: [] }, token));
    const payload = (await response.json()) as ErrorPayload;

    expect(response.status).toBe(400);
    expect(payload.error.code).toBe("MEDIA_VALIDATION_FAILED");
  });

  it("lists and reads a batch by id, and returns 404 for an unknown batch", async () => {
    const token = await staffTokenWithScope("media-manager", "01712345678");
    const created = await createBatch(token);

    const listResponse = await listBatchesRoute(jsonRequest("GET", undefined, token));
    const list = (await listResponse.json()) as { batches: { id: string }[] };

    expect(listResponse.status).toBe(200);
    expect(list.batches.map((batch) => batch.id)).toContain(created.batch.id);

    const detailResponse = await getBatchRoute(
      jsonRequest("GET", undefined, token, `${BASE}/${created.batch.id}`),
      context(created.batch.id),
    );

    expect(detailResponse.status).toBe(200);

    const missingResponse = await getBatchRoute(
      jsonRequest("GET", undefined, token, `${BASE}/missing`),
      context("missing"),
    );
    const missing = (await missingResponse.json()) as ErrorPayload;

    expect(missingResponse.status).toBe(404);
    expect(missing.error.code).toBe("MEDIA_BATCH_NOT_FOUND");
  });

  it("caps the batch register at the requested page size", async () => {
    const token = await staffTokenWithScope("media-manager", "01712345678");
    await createBatch(token, "a.mp4");
    await createBatch(token, "b.mp4");
    await createBatch(token, "c.mp4");

    const response = await listBatchesRoute(jsonRequest("GET", undefined, token, `${BASE}?limit=2`));
    const payload = (await response.json()) as { batches: unknown[] };

    expect(response.status).toBe(200);
    expect(payload.batches).toHaveLength(2);
  });

  it("verifies an upload, edits its mapping, and re-issues its ticket", async () => {
    const token = await staffTokenWithScope("media-manager", "01712345678");
    const created = await createBatch(token);
    const target = created.assets[0];

    getMemoryObjectStore().simulateUpload(target.objectKey, 4096);

    const completeResponse = await completeAssetRoute(
      jsonRequest("POST", undefined, token, `${BASE}/assets/${target.id}/complete`),
      context(target.id),
    );
    const completed = (await completeResponse.json()) as { asset: { status: string; sizeBytes: number } };

    expect(completeResponse.status).toBe(200);
    expect(completed.asset).toMatchObject({ status: "uploaded", sizeBytes: 4096 });

    const mappingResponse = await updateAssetRoute(
      jsonRequest("PATCH", { kind: "document", tags: ["archaeology"] }, token, `${BASE}/assets/${target.id}`),
      context(target.id),
    );
    const mapped = (await mappingResponse.json()) as { asset: { kind: string; tags: string[] } };

    expect(mappingResponse.status).toBe(200);
    expect(mapped.asset).toMatchObject({ kind: "document", tags: ["archaeology"] });

    const reissueResponse = await reissueUploadRoute(
      jsonRequest("POST", undefined, token, `${BASE}/assets/${target.id}/upload-url`),
      context(target.id),
    );

    expect(reissueResponse.status).toBe(200);
  });

  it("reports 404 when an asset's object is missing from storage", async () => {
    const token = await staffTokenWithScope("media-manager", "01712345678");
    const created = await createBatch(token);

    const response = await completeAssetRoute(
      jsonRequest("POST", undefined, token, `${BASE}/assets/${created.assets[0].id}/complete`),
      context(created.assets[0].id),
    );
    const payload = (await response.json()) as ErrorPayload;

    expect(response.status).toBe(404);
    expect(payload.error.code).toBe("MEDIA_OBJECT_MISSING");
  });

  it("refuses to publish until uploads finish, then publishes the batch", async () => {
    const token = await staffTokenWithScope("media-manager", "01712345678");
    const created = await createBatch(token);

    const incompleteResponse = await decideBatchRoute(
      jsonRequest("PATCH", { status: "published", updatedAt: created.batch.updatedAt }, token, `${BASE}/${created.batch.id}`),
      context(created.batch.id),
    );
    const incomplete = (await incompleteResponse.json()) as ErrorPayload;

    expect(incompleteResponse.status).toBe(409);
    expect(incomplete.error.code).toBe("MEDIA_UPLOAD_INCOMPLETE");

    getMemoryObjectStore().simulateUpload(created.assets[0].objectKey, 4096);
    await completeAssetRoute(
      jsonRequest("POST", undefined, token, `${BASE}/assets/${created.assets[0].id}/complete`),
      context(created.assets[0].id),
    );

    const publishResponse = await decideBatchRoute(
      jsonRequest("PATCH", { status: "published", updatedAt: created.batch.updatedAt }, token, `${BASE}/${created.batch.id}`),
      context(created.batch.id),
    );
    const published = (await publishResponse.json()) as { batch: { status: string } };

    expect(publishResponse.status).toBe(200);
    expect(published.batch.status).toBe("published");
  });

  it("requires an updatedAt and a known status on the lifecycle decision", async () => {
    const token = await staffTokenWithScope("media-manager", "01712345678");
    const created = await createBatch(token);

    const missingUpdatedAt = await decideBatchRoute(
      jsonRequest("PATCH", { status: "published" }, token, `${BASE}/${created.batch.id}`),
      context(created.batch.id),
    );
    expect(missingUpdatedAt.status).toBe(400);

    const badStatus = await decideBatchRoute(
      jsonRequest("PATCH", { status: "archived", updatedAt: created.batch.updatedAt }, token, `${BASE}/${created.batch.id}`),
      context(created.batch.id),
    );
    const payload = (await badStatus.json()) as ErrorPayload;

    expect(badStatus.status).toBe(400);
    expect(payload.error.code).toBe("MEDIA_VALIDATION_FAILED");
  });
});
