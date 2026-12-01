import { redirect } from "next/navigation";

import { getPublishedEpisode } from "@/src/modules/episodes/application/episode-service";

export const dynamic = "force-dynamic";

/**
 * The `/episodes/{id}` player is retired in favour of `/archive/{id}`, which is keyed by the
 * monograph id the catalog links. This shim resolves the episode and forwards to that title page so
 * an old deep link still lands on a playable page instead of a 404.
 */
export default async function EpisodePlayerPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  let target = "/archive";

  try {
    const episode = await getPublishedEpisode(id);
    target = `/archive/${episode.researchItemId}`;
  } catch {
    target = "/archive";
  }

  redirect(target);
}
