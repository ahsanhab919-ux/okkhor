import { NextRequest } from "next/server";

import { GET as masterPlaylist } from "@/app/api/media/hls/[episodeId]/master.m3u8/route";
import type { Episode } from "@/src/modules/episodes/domain/episode-types";
import { getEpisodeRepository } from "@/src/modules/episodes/infrastructure/episode-repository";
import { resetEpisodeStoreForTesting } from "@/src/modules/episodes/infrastructure/episode-store";
import { provisionUser } from "@/src/modules/identity/application/auth-service";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import { getMemoryObjectStore } from "@/src/modules/media/infrastructure/memory-object-store";
import { resetObjectStoreForTesting } from "@/src/modules/media/infrastructure/object-store";
import { getMembershipRepository } from "@/src/modules/membership/infrastructure/membership-repository";
import { resetMembershipStoreForTesting } from "@/src/modules/membership/infrastructure/membership-store";

const MASTER = [
  "#EXTM3U",
  "#EXT-X-STREAM-INF:BANDWIDTH=300000,RESOLUTION=426x240",
  "240p/index.m3u8",
  "#EXT-X-STREAM-INF:BANDWIDTH=700000,RESOLUTION=640x360",
  "360p/index.m3u8",
  "",
].join("\n");

function context(episodeId: string) {
  return { params: Promise.resolve({ episodeId }) };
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
    videoReference: `media/${id}/hls/master.m3u8`,
    durationSeconds: 420,
    discipline: "oceanography",
    notesEn: "Notes.",
    notesBn: "নোট।",
    captionTracks: [],
    status: "published",
    approvedBy: "publisher-1",
    publishedAt: now,
    reviewedAt: now,
    createdAt: now,
    updatedAt: now,
  };
}

async function storeMaster(episode: Episode) {
  await getMemoryObjectStore().putObject(
    episode.videoReference as string,
    new TextEncoder().encode(MASTER),
    "application/vnd.apple.mpegurl",
  );
}

describe("HLS master-playlist route", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetEpisodeStoreForTesting();
    resetMembershipStoreForTesting();
    resetObjectStoreForTesting();
  });

  it("serves a signed playlist for a free episode to a signed-out visitor", async () => {
    const episode = hlsEpisode("ep-1", "free");
    await getEpisodeRepository().saveEpisode(episode);
    await storeMaster(episode);

    const response = await masterPlaylist(request(), context("ep-1"));
    const body = await response.text();

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/vnd.apple.mpegurl");
    expect(body).toContain("memory://object-store/media/ep-1/hls/240p/index.m3u8");
  });

  it("refuses a members-only playlist to a non-member with 403", async () => {
    const episode = hlsEpisode("ep-2", "members_only");
    await getEpisodeRepository().saveEpisode(episode);
    await storeMaster(episode);

    const response = await masterPlaylist(request(), context("ep-2"));

    expect(response.status).toBe(403);
  });

  it("serves the playlist to a member with active access", async () => {
    const episode = hlsEpisode("ep-3", "members_only");
    await getEpisodeRepository().saveEpisode(episode);
    await storeMaster(episode);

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

    const response = await masterPlaylist(request(session.tokens.accessToken), context("ep-3"));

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
});
