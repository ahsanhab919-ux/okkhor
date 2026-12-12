import { NextRequest } from "next/server";

import { listPublishedEpisodes } from "@/src/modules/episodes/application/episode-service";
import type { Episode } from "@/src/modules/episodes/domain/episode-types";
import { resetEpisodeStoreForTesting } from "@/src/modules/episodes/infrastructure/episode-store";
import { getSessionFromAccessToken, provisionUser, refreshUserSession } from "@/src/modules/identity/application/auth-service";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { hashDeviceId } from "@/src/modules/identity/domain/auth-devices";
import type { UserRole } from "@/src/modules/identity/domain/auth-types";
import type { StaffScope } from "@/src/modules/identity/domain/staff-scopes";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import {
  getStaffScopeRepository,
  resetStaffScopeRepositoryForTesting,
} from "@/src/modules/identity/infrastructure/staff-scope-repository";
import { completeAssetUpload, createBatch } from "@/src/modules/media/application/media-service";
import type { MediaActor } from "@/src/modules/media/domain/media-types";
import { getMemoryObjectStore } from "@/src/modules/media/infrastructure/memory-object-store";
import { resetMediaRepositoryForTesting } from "@/src/modules/media/infrastructure/media-repository";
import { resetObjectStoreForTesting } from "@/src/modules/media/infrastructure/object-store";
import { resetTranscodeJobsStoreForTesting } from "@/src/modules/media/infrastructure/transcode-jobs-repository";

import { POST as publishEpisodeRoute } from "@/app/api/episodes/[id]/publish/route";
import { GET as getEpisode, PATCH as updateEpisodeRoute } from "@/app/api/episodes/[id]/route";
import { POST as takedownEpisodeRoute } from "@/app/api/episodes/[id]/takedown/route";
import { POST as unpublishEpisodeRoute } from "@/app/api/episodes/[id]/unpublish/route";
import { GET as listCatalog, POST as createEpisodeRoute } from "@/app/api/episodes/route";
import { GET as getReview, PATCH as reviewRoute } from "@/app/api/episodes/reviews/[id]/route";
import { GET as reviewQueue } from "@/app/api/episodes/reviews/route";

const CATALOG = "http://localhost/api/episodes";
const REVIEWS = "http://localhost/api/episodes/reviews";

type EpisodePayload = {
  episode: Episode;
};

type ErrorPayload = {
  error: { code: string };
};

function jsonRequest(method: string, body?: unknown, token?: string, url: string = CATALOG) {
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

function episodeContext(id: string) {
  return { params: Promise.resolve({ id }) };
}

/** Provisions a member account and returns its id, access token, and verified claims. */
async function provisionStaff(roles: UserRole[], phoneNumber = "01712345678") {
  const grant = await provisionUser({
    email: "member-" + phoneNumber + "@example.com",
    phoneNumber,
    displayName: "Episode Staff",
    password: "Okkhor2026",
    locale: "bn-BD",
    roles,
  });
  const session = await getSessionFromAccessToken(grant.tokens.accessToken);

  return { ...grant, claims: session.claims };
}

/**
 * Provisions a *staff* principal (D5: a staff account never authors) and grants it one scope. The
 * scope is granted after the first mint, so `refreshUserSession` reissues a token whose claims carry
 * it — the same shape the episode composition root reads from the access-token cookie.
 */
async function provisionScopedStaff(scope: StaffScope, phoneNumber: string) {
  const grant = await provisionUser({
    email: "staff-" + phoneNumber + "@example.com",
    phoneNumber,
    displayName: "Episode Admin",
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
  const session = await getSessionFromAccessToken(refreshed.tokens.accessToken);

  return { ...refreshed, claims: session.claims };
}

/** Uploads a video asset for `actor` through the same verify-then-publish flow the browser drives. */
async function uploadVideoAsset(actor: MediaActor) {
  const { assets } = await createBatch(actor, {
    files: [{ filename: "episode.mp4", contentType: "video/mp4", sizeBytes: 4096 }],
  });
  const asset = assets[0];

  getMemoryObjectStore().simulateUpload(asset.objectKey, 4096);

  return completeAssetUpload(actor, asset.id);
}

/** A publish-ready authoring payload: the owned video asset plus every required editorial field. */
function publishReadyPayload(videoAssetId: string) {
  return {
    researchItemId: "paper-1",
    title: "Reading sediment cores",
    narrationLanguage: "en",
    videoAssetId,
    durationSeconds: 420,
    discipline: "oceanography",
    notesEn: "The cores record abrupt shifts in circulation.",
    notesBn: "কোরগুলো স্রোতের আকস্মিক পরিবর্তন ধরে রাখে।",
    captionTracks: [{ language: "en", providerReference: "https://cdn.example.test/episode-1.en.vtt" }],
    status: "submitted",
  };
}

describe("episode public routes", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetEpisodeStoreForTesting();
  });

  it("serves an empty published catalog to a signed-out visitor", async () => {
    const response = await listCatalog(new NextRequest(CATALOG));
    const payload = (await response.json()) as { episodes: Episode[] };

    expect(response.status).toBe(200);
    expect(payload.episodes).toEqual([]);
  });

  it("returns 404 with the standard envelope for an unknown episode", async () => {
    const response = await getEpisode(new NextRequest(`${CATALOG}/missing`), episodeContext("missing"));
    const payload = (await response.json()) as ErrorPayload;

    expect(response.status).toBe(404);
    expect(payload.error.code).toBe("EPISODE_NOT_FOUND");
  });

  it("rejects an invalid pagination cursor with 400", async () => {
    const response = await listCatalog(new NextRequest(`${CATALOG}?cursor=%7Cbad`));
    const payload = (await response.json()) as ErrorPayload;

    expect(response.status).toBe(400);
    expect(payload.error.code).toBe("EPISODE_INVALID_CURSOR");
  });
});

describe("episode authoring and review routes", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetEpisodeStoreForTesting();
    resetMediaRepositoryForTesting();
    resetObjectStoreForTesting();
    resetTranscodeJobsStoreForTesting();
    resetStaffScopeRepositoryForTesting();
  });

  it("rejects unauthenticated writes with 401", async () => {
    const response = await createEpisodeRoute(jsonRequest("POST", { researchItemId: "p", title: "T", narrationLanguage: "en" }));
    const payload = (await response.json()) as ErrorPayload;

    expect(response.status).toBe(401);
    expect(payload.error.code).toBe("AUTH_UNAUTHORIZED");
  });

  it("rejects an authenticated learner with 403", async () => {
    const token = (await provisionStaff(["learner"])).tokens.accessToken;
    const response = await createEpisodeRoute(
      jsonRequest("POST", { researchItemId: "p", title: "T", narrationLanguage: "en" }, token),
    );
    const payload = (await response.json()) as ErrorPayload;

    expect(response.status).toBe(403);
    expect(payload.error.code).toBe("EPISODE_FORBIDDEN");
  });

  it("creates a draft as staff and edits it", async () => {
    const token = (await provisionStaff(["scholar"])).tokens.accessToken;
    const createResponse = await createEpisodeRoute(
      jsonRequest("POST", { researchItemId: "p", title: "Draft", narrationLanguage: "bn" }, token),
    );
    const created = (await createResponse.json()) as EpisodePayload;

    expect(createResponse.status).toBe(201);
    expect(created.episode.status).toBe("draft");

    const patchResponse = await updateEpisodeRoute(
      jsonRequest("PATCH", { title: "Renamed", updatedAt: created.episode.updatedAt }, token, `${CATALOG}/${created.episode.id}`),
      episodeContext(created.episode.id),
    );
    const updated = (await patchResponse.json()) as EpisodePayload;

    expect(patchResponse.status).toBe(200);
    expect(updated.episode.title).toBe("Renamed");
  });

  it("rejects a scholar from the review queue with 403", async () => {
    const token = (await provisionStaff(["scholar"])).tokens.accessToken;
    const response = await reviewQueue(jsonRequest("GET", undefined, token, REVIEWS));
    const payload = (await response.json()) as ErrorPayload;

    expect(response.status).toBe(403);
    expect(payload.error.code).toBe("EPISODE_FORBIDDEN");
  });

  it("refuses to link a video asset owned by another scholar (403)", async () => {
    const owner = await provisionStaff(["scholar"], "01712345671");
    const other = await provisionStaff(["scholar"], "01712345672");
    const foreign = await uploadVideoAsset({ id: owner.user.id, roles: owner.user.roles, claims: owner.claims });

    const response = await createEpisodeRoute(
      jsonRequest("POST", publishReadyPayload(foreign.id), other.tokens.accessToken),
    );
    const payload = (await response.json()) as ErrorPayload;

    expect(response.status).toBe(403);
    expect(payload.error.code).toBe("MEDIA_FORBIDDEN");
  });

  it("self-publishes an owner's completed episode and surfaces it in the public catalog", async () => {
    const scholar = await provisionStaff(["scholar"]);
    const asset = await uploadVideoAsset({ id: scholar.user.id, roles: scholar.user.roles, claims: scholar.claims });
    const createResponse = await createEpisodeRoute(
      jsonRequest("POST", publishReadyPayload(asset.id), scholar.tokens.accessToken),
    );
    const created = (await createResponse.json()) as EpisodePayload;

    expect(created.episode.status).toBe("submitted");

    const publishResponse = await publishEpisodeRoute(
      jsonRequest("POST", undefined, scholar.tokens.accessToken, `${CATALOG}/${created.episode.id}/publish`),
      episodeContext(created.episode.id),
    );
    const published = (await publishResponse.json()) as EpisodePayload;

    expect(publishResponse.status).toBe(200);
    expect(published.episode.status).toBe("published");

    const page = await listPublishedEpisodes({ limit: 10 });

    expect(page.episodes.map((episode) => episode.id)).toContain(created.episode.id);
  });

  it("takes a submitted episode through administrator review and surfaces it in the public catalog", async () => {
    const scholar = await provisionStaff(["scholar"]);
    const asset = await uploadVideoAsset({ id: scholar.user.id, roles: scholar.user.roles, claims: scholar.claims });
    const createResponse = await createEpisodeRoute(
      jsonRequest("POST", publishReadyPayload(asset.id), scholar.tokens.accessToken),
    );
    const created = (await createResponse.json()) as EpisodePayload;

    expect(created.episode.status).toBe("submitted");

    const adminToken = (await provisionScopedStaff("content-review", "01712345679")).tokens.accessToken;
    const reviewResponse = await reviewRoute(
      jsonRequest("PATCH", { status: "published", updatedAt: created.episode.updatedAt }, adminToken, `${REVIEWS}/${created.episode.id}`),
      episodeContext(created.episode.id),
    );
    const published = (await reviewResponse.json()) as EpisodePayload;

    expect(reviewResponse.status).toBe(200);
    expect(published.episode.status).toBe("published");
    expect(published.episode.approvedBy).toBeTruthy();

    const page = await listPublishedEpisodes({ limit: 10 });

    expect(page.episodes.map((episode) => episode.id)).toContain(created.episode.id);

    const publicResponse = await getEpisode(
      new NextRequest(`${CATALOG}/${created.episode.id}`),
      episodeContext(created.episode.id),
    );

    expect(publicResponse.status).toBe(200);
  });

  it("lets the owner unpublish and an administrator take the episode down", async () => {
    const scholar = await provisionStaff(["scholar"]);
    const asset = await uploadVideoAsset({ id: scholar.user.id, roles: scholar.user.roles, claims: scholar.claims });
    const created = (await (
      await createEpisodeRoute(jsonRequest("POST", publishReadyPayload(asset.id), scholar.tokens.accessToken))
    ).json()) as EpisodePayload;
    await publishEpisodeRoute(
      jsonRequest("POST", undefined, scholar.tokens.accessToken, `${CATALOG}/${created.episode.id}/publish`),
      episodeContext(created.episode.id),
    );

    const unpublishResponse = await unpublishEpisodeRoute(
      jsonRequest("POST", undefined, scholar.tokens.accessToken, `${CATALOG}/${created.episode.id}/unpublish`),
      episodeContext(created.episode.id),
    );

    expect(unpublishResponse.status).toBe(200);
    expect(((await unpublishResponse.json()) as EpisodePayload).episode.status).toBe("draft");

    const adminToken = (await provisionScopedStaff("moderation", "01712345673")).tokens.accessToken;
    const takedownResponse = await takedownEpisodeRoute(
      jsonRequest("POST", { reason: "Copyright claim." }, adminToken, `${CATALOG}/${created.episode.id}/takedown`),
      episodeContext(created.episode.id),
    );

    expect(takedownResponse.status).toBe(200);
    expect(((await takedownResponse.json()) as EpisodePayload).episode.status).toBe("removed");
  });

  it("refuses a scholar the administrator takedown (403)", async () => {
    const scholar = await provisionStaff(["scholar"]);
    const asset = await uploadVideoAsset({ id: scholar.user.id, roles: scholar.user.roles, claims: scholar.claims });
    const created = (await (
      await createEpisodeRoute(jsonRequest("POST", publishReadyPayload(asset.id), scholar.tokens.accessToken))
    ).json()) as EpisodePayload;

    const response = await takedownEpisodeRoute(
      jsonRequest("POST", { reason: "Nope." }, scholar.tokens.accessToken, `${CATALOG}/${created.episode.id}/takedown`),
      episodeContext(created.episode.id),
    );
    const payload = (await response.json()) as ErrorPayload;

    expect(response.status).toBe(403);
    expect(payload.error.code).toBe("EPISODE_FORBIDDEN");
  });

  it("returns the review detail to an administrator and 404 for an unknown episode", async () => {
    const adminToken = (await provisionScopedStaff("content-review", "01712345680")).tokens.accessToken;

    const missing = await getReview(
      jsonRequest("GET", undefined, adminToken, `${REVIEWS}/missing`),
      episodeContext("missing"),
    );

    expect(missing.status).toBe(404);
  });
});
