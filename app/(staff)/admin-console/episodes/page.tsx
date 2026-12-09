import { redirect } from "next/navigation";
import { listPublishedItems } from "@/src/modules/content/application/content-service";
import { listEpisodes } from "@/src/modules/episodes/application/episode-service";
import {
  canApproveEpisodes,
  canPrepareEpisodes,
} from "@/src/modules/episodes/domain/episode-authorization";
import type { Episode } from "@/src/modules/episodes/domain/episode-types";
import { getEpisodeRepository } from "@/src/modules/episodes/infrastructure/episode-repository";
import {
  AdminEpisodesConsoleScreen,
  type AdminEpisodeRow,
} from "@/src/modules/experience/ui/admin-console";
import { listMembers } from "@/src/modules/identity/application/auth-service";

import { getSettingsViewer } from "../../../settings-session";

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
    videoProvider: episode.videoProvider ?? "",
    videoReference: episode.videoReference ?? "",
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
  const viewer = await getSettingsViewer();

  if (!viewer || !viewer.user.roles.includes("admin")) {
    redirect("/auth");
  }

  const repository = getEpisodeRepository();
  const granted = await repository.isPublisher(viewer.user.id);
  const actor = { id: viewer.user.id, roles: viewer.user.roles, canPublish: granted };

  const [episodes, papers, members] = await Promise.all([
    listEpisodes(actor),
    listPublishedItems({ limit: 50 }),
    listMembers({ id: viewer.user.id, roles: viewer.user.roles }),
  ]);

  const staff = members
    .filter((member) => member.roles.includes("scholar") || member.roles.includes("admin"))
    .slice(0, 100);
  const publishers = await Promise.all(
    staff.map(async (member) => ({
      id: member.id,
      displayName: member.displayName,
      roles: member.roles,
      canPublish: await repository.isPublisher(member.id),
    })),
  );

  return (
    <AdminEpisodesConsoleScreen
      initialEpisodes={episodes.map(toRow)}
      papers={papers.items.map((paper) => ({ id: paper.id, title: paper.title }))}
      publishers={publishers}
      canPrepare={canPrepareEpisodes(actor.roles)}
      canPublish={canApproveEpisodes(actor)}
    />
  );
}
