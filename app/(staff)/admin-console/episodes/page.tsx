import { redirect } from "next/navigation";
import { listPublishedItems } from "@/src/modules/content/application/content-service";
import {
  getPublishingPreference,
  listEpisodes,
} from "@/src/modules/episodes/application/episode-service";
import {
  canPrepareEpisodes,
  canRemoveEpisode,
  canReviewEpisodes,
} from "@/src/modules/episodes/domain/episode-authorization";
import type { Episode } from "@/src/modules/episodes/domain/episode-types";
import {
  AdminEpisodesConsoleScreen,
  type AdminEpisodeRow,
  type AdminStaffPreference,
} from "@/src/modules/experience/ui/admin-console/admin-episodes-screen";
import { EpisodeMediaExtrasPanel } from "@/src/modules/experience/ui/admin-console/episode-media-extras-panel";
import { listMembers } from "@/src/modules/identity/application/auth-service";
import { hasScope, isStaff } from "@/src/modules/identity/domain/staff-authorization";

import { getStaffViewer } from "../../../settings-session";

export const dynamic = "force-dynamic";

function captionReference(episode: Episode, language: "bn" | "en"): string {
  const track = episode.captionTracks.find((entry) => entry.language === language);
  return track?.providerReference ?? "";
}

/** Resolve every field to a plain string so the island is a pure view (`ADR-002`). */
function toRow(episode: Episode): AdminEpisodeRow {
  return {
    id: episode.id,
    title: episode.title,
    description: episode.description ?? "",
    status: episode.status,
    researchItemId: episode.researchItemId,
    narrationLanguage: episode.narrationLanguage,
    accessLevel: episode.accessLevel,
    videoAssetId: episode.videoAssetId ?? "",
    durationSeconds: episode.durationSeconds ? String(episode.durationSeconds) : "",
    discipline: episode.discipline ?? "",
    notesEn: episode.notesEn ?? "",
    notesBn: episode.notesBn ?? "",
    editorialBrief: episode.editorialBrief ?? "",
    tags: episode.tags.join(", "),
    captionEn: captionReference(episode, "en"),
    captionBn: captionReference(episode, "bn"),
    updatedAt: episode.updatedAt,
  };
}

export default async function AdminConsoleEpisodesPage() {
  const viewer = await getStaffViewer();

  if (!viewer) {
    redirect("/auth/admin?next=%2Fadmin-console%2Fepisodes");
  }

  if (!isStaff(viewer.claims)) {
    redirect("/home");
  }

  if (!hasScope(viewer.claims, "content-review")) {
    redirect("/admin-console");
  }

  const actor = { id: viewer.user.id, roles: viewer.user.roles, claims: viewer.claims };

  const [episodes, papers, members] = await Promise.all([
    listEpisodes(actor),
    listPublishedItems({ limit: 50 }),
    listMembers({ id: viewer.user.id, roles: viewer.user.roles, claims: viewer.claims }),
  ]);

  // Staff are a separate account kind under D5, so a publisher preference exists only for a scholar.
  const staff = members.filter((member) => member.roles.includes("scholar")).slice(0, 100);
  const preferences: AdminStaffPreference[] = await Promise.all(
    staff.map(async (member) => ({
      id: member.id,
      displayName: member.displayName,
      roles: member.roles,
      holdForReview: (await getPublishingPreference(actor, member.id)).holdForReview,
    })),
  );

  return (
    <>
      <AdminEpisodesConsoleScreen
        initialEpisodes={episodes.map(toRow)}
        papers={papers.items.map((paper) => ({ id: paper.id, title: paper.title }))}
        staff={preferences}
        canPrepare={canPrepareEpisodes(actor.claims)}
        canReview={canReviewEpisodes(actor.claims)}
        canRemove={canRemoveEpisode(actor.claims)}
      />
      <EpisodeMediaExtrasPanel
        episodes={episodes.map((ep) => ({ id: ep.id, title: ep.title }))}
      />
    </>
  );
}
