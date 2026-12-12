import { createHmac } from "node:crypto";

import { NextRequest } from "next/server";
import { afterEach, vi } from "vitest";

import { GET as variantPlaylist } from "@/app/api/media/hls/[episodeId]/[rendition]/index.m3u8/route";
import { GET as masterPlaylist } from "@/app/api/media/hls/[episodeId]/master.m3u8/route";
import type { Episode } from "@/src/modules/episodes/domain/episode-types";
import { getEpisodeRepository } from "@/src/modules/episodes/infrastructure/episode-repository";
import { resetEpisodeStoreForTesting } from "@/src/modules/episodes/infrastructure/episode-store";
import { provisionUser } from "@/src/modules/identity/application/auth-service";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import { MEDIA_VIEWER_COOKIE } from "@/src/modules/media/application/media-viewer-binding";
import { getMemoryObjectStore } from "@/src/modules/media/infrastructure/memory-object-store";
import { getObjectStore, resetObjectStoreForTesting } from "@/src/modules/media/infrastructure/object-store";
import { getMembershipRepository } from "@/src/modules/membership/infrastructure/membership-repository";
import { resetMembershipStoreForTesting } from "@/src/modules/membership/infrastructure/membership-store";
import { openStream } from "@/src/modules/playback-streams/application/playback-stream-service";
import { resetPlaybackStreamStoreForTesting } from "@/src/modules/playback-streams/infrastructure/playback-stream-store";

const MASTER = [
  "#EXTM3U",
  "#EXT-X-STREAM-INF:BANDWIDTH=300000,RESOLUTION=426x240",
  "0/index.m3u8",
  "#EXT-X-STREAM-INF:BANDWIDTH=700000,RESOLUTION=640x360",
  "1/index.m3u8",
  "",
].join("\n");

const MASTER_WITH_1080 = [
  "#EXTM3U",
  "#EXT-X-STREAM-INF:BANDWIDTH=700000,RESOLUTION=640x360",
  "360p/index.m3u8",
  "#EXT-X-STREAM-INF:BANDWIDTH=5000000,RESOLUTION=1920x1080",
  "1080p/index.m3u8",
  "",
].join("\n");

const VARIANT = [
  "#EXTM3U",
  "#EXT-X-VERSION:3",
  "#EXT-X-TARGETDURATION:6",
  "#EXTINF:6.000,",
  "segment_000.ts",
  "#EXTINF:6.000,",
  "segment_001.ts",
  "#EXT-X-ENDLIST",
  "",
].join("\n");

function context(episodeId: string) {
  return { params: Promise.resolve({ episodeId }) };
}

function variantContext(episodeId: string, rendition: string) {
  return { params: Promise.resolve({ episodeId, rendition }) };
}

function request(token?: string) {
  const req = new NextRequest("http://localhost/api/media/hls/ep-1/master.m3u8");

  if (token) {
    req.cookies.set(ACCESS_TOKEN_COOKIE, token);
  }

  return req;
}

function hlsEpisode(id: string, accessLevel: "free" | "members_only"): Episode {
  const now = "2026-01-01T00:00:00.000Z";

  return {
    id,
    researchItemId: "paper-1",
    title: "Adaptive stream",
    narrationLanguage: "en",
    accessLevel,
    videoProvider: "hls",
    videoReference: `media/batch-1/asset-${id}/hls/master.m3u8`,
    durationSeconds: 420,
    discipline: "oceanography",
    notesEn: "Notes.",
    notesBn: "নোট।",
    tags: [],
    captionTracks: [],
    status: "published",
    approvedBy: "publisher-1",
    publishedAt: now,
    reviewedAt: now,
    createdAt: now,
    updatedAt: now,
  };
}

async function storeLadder(episode: Episode) {
  const prefix = (episode.videoReference as string).replace(/\/master\.m3u8$/, "");
  await getMemoryObjectStore().putObject(
    `${prefix}/master.m3u8`,
    new TextEncoder().encode(MASTER),
    "application/vnd.apple.mpegurl",
  );
  await getMemoryObjectStore().putObject(
    `${prefix}/0/index.m3u8`,
    new TextEncoder().encode(VARIANT),
    "application/vnd.apple.mpegurl",
  );
}

describe("HLS master and variant playlist routes", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetEpisodeStoreForTesting();
    resetMembershipStoreForTesting();
    resetPlaybackStreamStoreForTesting();
    resetObjectStoreForTesting();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("rewrites master playlist renditions to gated app variant routes", async () => {
    const episode = hlsEpisode("ep-1", "free");
    await getEpisodeRepository().saveEpisode(episode);
    await storeLadder(episode);

    const response = await masterPlaylist(request(), context("ep-1"));
    const body = await response.text();

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/vnd.apple.mpegurl");
    expect(body).toContain("/api/media/hls/ep-1/0/index.m3u8");
    expect(body).toContain("/api/media/hls/ep-1/1/index.m3u8");
  });

  it("signs every segment URI in a variant playlist for an allowed viewer", async () => {
    const episode = hlsEpisode("ep-1", "free");
    await getEpisodeRepository().saveEpisode(episode);
    await storeLadder(episode);

    const response = await variantPlaylist(request(), variantContext("ep-1", "0"));
    const body = await response.text();

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/vnd.apple.mpegurl");
    expect(body).toContain("memory://object-store/media/batch-1/asset-ep-1/hls/0/segment_000.ts");
    expect(body).toContain("memory://object-store/media/batch-1/asset-ep-1/hls/0/segment_001.ts");
  });

  it("refuses a members-only master and variant playlist to a non-member with 403", async () => {
    const episode = hlsEpisode("ep-2", "members_only");
    await getEpisodeRepository().saveEpisode(episode);
    await storeLadder(episode);

    const masterRes = await masterPlaylist(request(), context("ep-2"));
    const variantRes = await variantPlaylist(request(), variantContext("ep-2", "0"));

    expect(masterRes.status).toBe(403);
    expect(variantRes.status).toBe(403);
  });

  it("rejects path-traversal rendition names with 404", async () => {
    const episode = hlsEpisode("ep-1", "free");
    await getEpisodeRepository().saveEpisode(episode);
    await storeLadder(episode);

    const response = await variantPlaylist(request(), variantContext("ep-1", ".."));

    expect(response.status).toBe(404);
  });

  it("serves playlists to a member with active access and an admitted stream", async () => {
    const episode = hlsEpisode("ep-3", "members_only");
    await getEpisodeRepository().saveEpisode(episode);
    await storeLadder(episode);

    const session = await provisionUser({
      email: "member-01710000031@example.com",
      phoneNumber: "01710000031",
      displayName: "Member",
      password: "Okkhor2026",
      locale: "bn-BD",
      roles: ["learner"],
    });
    await getMembershipRepository().upsertMembership({
      userId: session.user.id,
      accessStartsAt: "2026-01-01T00:00:00.000Z",
      accessEndsAt: "2999-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    });
    await openStream({ id: session.user.id, roles: ["learner"] }, { episodeId: "ep-3" });

    const masterRes = await masterPlaylist(request(session.tokens.accessToken), context("ep-3"));
    const variantRes = await variantPlaylist(
      request(session.tokens.accessToken),
      variantContext("ep-3", "0"),
    );

    expect(masterRes.status).toBe(200);
    expect(variantRes.status).toBe(200);
  });

  it("refuses a members-only playlist to a member with no admitted stream, then allows it once a stream opens", async () => {
    const episode = hlsEpisode("ep-5", "members_only");
    await getEpisodeRepository().saveEpisode(episode);
    await storeLadder(episode);

    const session = await provisionUser({
      email: "member-01710000032@example.com",
      phoneNumber: "01710000032",
      displayName: "Member",
      password: "Okkhor2026",
      locale: "bn-BD",
      roles: ["learner"],
    });
    await getMembershipRepository().upsertMembership({
      userId: session.user.id,
      accessStartsAt: "2026-01-01T00:00:00.000Z",
      accessEndsAt: "2999-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    });

    // Paid delivery is bound to an admitted stream (`§4.5-2`): access alone is not enough.
    const denied = await masterPlaylist(request(session.tokens.accessToken), context("ep-5"));
    expect(denied.status).toBe(403);

    await openStream({ id: session.user.id, roles: ["learner"] }, { episodeId: "ep-5" });

    const allowed = await masterPlaylist(request(session.tokens.accessToken), context("ep-5"));
    expect(allowed.status).toBe(200);
  });

  it("keeps a free title playable without an admitted stream", async () => {
    const episode = hlsEpisode("ep-6", "free");
    await getEpisodeRepository().saveEpisode(episode);
    await storeLadder(episode);

    const response = await masterPlaylist(request(), context("ep-6"));

    expect(response.status).toBe(200);
  });

  it("returns 404 for an episode that is not an HLS title", async () => {
    const episode = {
      ...hlsEpisode("ep-4", "free"),
      videoProvider: "url",
      videoReference: "https://cdn.test/x.mp4",
    };
    await getEpisodeRepository().saveEpisode(episode);

    const response = await masterPlaylist(request(), context("ep-4"));

    expect(response.status).toBe(404);
  });

  it("serves segments from the configured CDN host with a signed token", async () => {
    vi.stubEnv("MEDIA_CDN_BASE_URL", "https://media.okkhor.io");
    vi.stubEnv("MEDIA_CDN_TOKEN_SECRET", "test-secret");

    const episode = hlsEpisode("ep-cdn", "free");
    await getEpisodeRepository().saveEpisode(episode);
    await storeLadder(episode);

    const response = await variantPlaylist(request(), variantContext("ep-cdn", "0"));
    const body = await response.text();

    expect(response.status).toBe(200);
    expect(body).toContain(
      "https://media.okkhor.io/media/batch-1/asset-ep-cdn/hls/0/segment_000.ts?expires=",
    );
    expect(body).toContain("signature=");
    expect(body).not.toContain("memory://object-store");
  });

  it("answers 503 when no segment URI can be signed", async () => {
    const episode = hlsEpisode("ep-1", "free");
    await getEpisodeRepository().saveEpisode(episode);
    await storeLadder(episode);

    const store = getObjectStore();
    const original = store.presignGet;
    store.presignGet = async () => {
      throw new Error("presign failed");
    };

    try {
      const response = await variantPlaylist(request(), variantContext("ep-1", "0"));

      expect(response.status).toBe(503);
    } finally {
      store.presignGet = original;
    }
  });

  it("withholds the 1080p variant from a free sample's master playlist", async () => {
    const episode = hlsEpisode("ep-free-hd", "free");
    await getEpisodeRepository().saveEpisode(episode);

    const prefix = (episode.videoReference as string).replace(/\/master\.m3u8$/, "");
    await getMemoryObjectStore().putObject(
      `${prefix}/master.m3u8`,
      new TextEncoder().encode(MASTER_WITH_1080),
      "application/vnd.apple.mpegurl",
    );

    const response = await masterPlaylist(request(), context("ep-free-hd"));
    const body = await response.text();

    expect(response.status).toBe(200);
    expect(body).toContain("/api/media/hls/ep-free-hd/360p/index.m3u8");
    expect(body).not.toContain("1080p");
  });

  it("keeps the 1080p variant for a members-only title with an admitted stream", async () => {
    const episode = hlsEpisode("ep-member-hd", "members_only");
    await getEpisodeRepository().saveEpisode(episode);

    const prefix = (episode.videoReference as string).replace(/\/master\.m3u8$/, "");
    await getMemoryObjectStore().putObject(
      `${prefix}/master.m3u8`,
      new TextEncoder().encode(MASTER_WITH_1080),
      "application/vnd.apple.mpegurl",
    );

    const session = await provisionUser({
      email: "member-01710000061@example.com",
      phoneNumber: "01710000061",
      displayName: "Member",
      password: "Okkhor2026",
      locale: "bn-BD",
      roles: ["learner"],
    });
    await getMembershipRepository().upsertMembership({
      userId: session.user.id,
      accessStartsAt: "2026-01-01T00:00:00.000Z",
      accessEndsAt: "2999-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    });
    await openStream({ id: session.user.id, roles: ["learner"] }, { episodeId: "ep-member-hd" });

    const response = await masterPlaylist(request(session.tokens.accessToken), context("ep-member-hd"));
    const body = await response.text();

    expect(response.status).toBe(200);
    expect(body).toContain("/api/media/hls/ep-member-hd/1080p/index.m3u8");
  });

  it("blocks a direct 1080p variant request for a free episode even though the object exists", async () => {
    const episode = hlsEpisode("ep-free-hd2", "free");
    await getEpisodeRepository().saveEpisode(episode);

    const prefix = (episode.videoReference as string).replace(/\/master\.m3u8$/, "");
    await getMemoryObjectStore().putObject(
      `${prefix}/master.m3u8`,
      new TextEncoder().encode(MASTER_WITH_1080),
      "application/vnd.apple.mpegurl",
    );
    // The 1080p object genuinely exists in storage; the server-side cap must refuse it regardless.
    await getMemoryObjectStore().putObject(
      `${prefix}/1080p/index.m3u8`,
      new TextEncoder().encode(VARIANT),
      "application/vnd.apple.mpegurl",
    );
    await getMemoryObjectStore().putObject(
      `${prefix}/360p/index.m3u8`,
      new TextEncoder().encode(VARIANT),
      "application/vnd.apple.mpegurl",
    );

    const blocked = await variantPlaylist(request(), variantContext("ep-free-hd2", "1080p"));
    const allowed = await variantPlaylist(request(), variantContext("ep-free-hd2", "360p"));

    expect(blocked.status).toBe(404);
    expect(allowed.status).toBe(200);
  });

  it("caps a mobile-tier member's members-only ladder and blocks a direct 1080p request", async () => {
    const episode = hlsEpisode("ep-mobile-hd", "members_only");
    await getEpisodeRepository().saveEpisode(episode);

    const prefix = (episode.videoReference as string).replace(/\/master\.m3u8$/, "");
    await getMemoryObjectStore().putObject(
      `${prefix}/master.m3u8`,
      new TextEncoder().encode(MASTER_WITH_1080),
      "application/vnd.apple.mpegurl",
    );
    await getMemoryObjectStore().putObject(
      `${prefix}/1080p/index.m3u8`,
      new TextEncoder().encode(VARIANT),
      "application/vnd.apple.mpegurl",
    );

    const session = await provisionUser({
      email: "member-01710000063@example.com",
      phoneNumber: "01710000063",
      displayName: "Member",
      password: "Okkhor2026",
      locale: "bn-BD",
      roles: ["learner"],
    });
    await getMembershipRepository().upsertMembership({
      userId: session.user.id,
      accessStartsAt: "2026-01-01T00:00:00.000Z",
      accessEndsAt: "2999-01-01T00:00:00.000Z",
      tier: "mobile",
      updatedAt: "2026-01-01T00:00:00.000Z",
    });
    await openStream({ id: session.user.id, roles: ["learner"] }, { episodeId: "ep-mobile-hd" });

    const masterRes = await masterPlaylist(request(session.tokens.accessToken), context("ep-mobile-hd"));
    const masterBody = await masterRes.text();
    const blocked = await variantPlaylist(
      request(session.tokens.accessToken),
      variantContext("ep-mobile-hd", "1080p"),
    );

    expect(masterRes.status).toBe(200);
    expect(masterBody).toContain("/api/media/hls/ep-mobile-hd/360p/index.m3u8");
    // The mobile plan caps at 720p, so the 1080p rung is neither advertised nor directly servable.
    expect(masterBody).not.toContain("1080p");
    expect(blocked.status).toBe(404);
  });

  it("binds a members-only delivery token to the viewer and issues a scoped viewer cookie (`M8`)", async () => {
    vi.stubEnv("MEDIA_CDN_BASE_URL", "https://media.okkhor.io");
    vi.stubEnv("MEDIA_CDN_TOKEN_SECRET", "test-secret");
    vi.stubEnv("MEDIA_VIEWER_COOKIE_DOMAIN", ".okkhor.io");

    const episode = hlsEpisode("ep-m8", "members_only");
    await getEpisodeRepository().saveEpisode(episode);
    await storeLadder(episode);

    const session = await provisionUser({
      email: "member-01710000071@example.com",
      phoneNumber: "01710000071",
      displayName: "Member",
      password: "Okkhor2026",
      locale: "bn-BD",
      roles: ["learner"],
    });
    await getMembershipRepository().upsertMembership({
      userId: session.user.id,
      accessStartsAt: "2026-01-01T00:00:00.000Z",
      accessEndsAt: "2999-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    });
    await openStream({ id: session.user.id, roles: ["learner"] }, { episodeId: "ep-m8" });

    const response = await variantPlaylist(
      request(session.tokens.accessToken),
      variantContext("ep-m8", "0"),
    );
    const body = await response.text();

    expect(response.status).toBe(200);

    // The delivery token is signed with the viewer the cookie carries (no device cookie → blank id).
    const viewer = `${session.user.id}:`;
    const key = "media/batch-1/asset-ep-m8/hls/0/segment_000.ts";
    const line = body.split("\n").find((entry) => entry.includes("segment_000.ts"));
    expect(line).toBeDefined();
    const url = new URL(line as string);
    const expires = url.searchParams.get("expires");
    const bound = createHmac("sha256", "test-secret")
      .update(`${key}\n${expires}\n${viewer}`)
      .digest("base64url");
    const unbound = createHmac("sha256", "test-secret")
      .update(`${key}\n${expires}\n`)
      .digest("base64url");

    expect(url.searchParams.get("signature")).toBe(bound);
    expect(url.searchParams.get("signature")).not.toBe(unbound);

    // The signed viewer cookie is set, domain-scoped, and closed to scripts.
    const setCookie = (response.headers.get("set-cookie") ?? "").toLowerCase();
    expect(setCookie).toContain(`${MEDIA_VIEWER_COOKIE.toLowerCase()}=`);
    expect(setCookie).toContain("domain=.okkhor.io");
    expect(setCookie).toContain("httponly");
    expect(setCookie).toContain("samesite=none");
  });

  it("delivers a free sample unbound and issues no viewer cookie (`M8`)", async () => {
    vi.stubEnv("MEDIA_CDN_BASE_URL", "https://media.okkhor.io");
    vi.stubEnv("MEDIA_CDN_TOKEN_SECRET", "test-secret");

    const episode = hlsEpisode("ep-m8-free", "free");
    await getEpisodeRepository().saveEpisode(episode);
    await storeLadder(episode);

    const response = await variantPlaylist(request(), variantContext("ep-m8-free", "0"));
    const body = await response.text();

    expect(response.status).toBe(200);

    const line = body.split("\n").find((entry) => entry.includes("segment_000.ts"));
    const url = new URL(line as string);
    const expires = url.searchParams.get("expires");
    const unbound = createHmac("sha256", "test-secret")
      .update(`media/batch-1/asset-ep-m8-free/hls/0/segment_000.ts\n${expires}\n`)
      .digest("base64url");

    expect(url.searchParams.get("signature")).toBe(unbound);
    expect(response.headers.get("set-cookie")).toBeNull();
  });
});
