import { getEpisodeRepository } from "@/src/modules/episodes/infrastructure/episode-repository";

/**
 * The `videoProvider` of an episode, or `null` when the episode does not exist. The QoE route uses it
 * to stamp the server-authoritative `expectedLane` onto a record (§6.2) — the client never reports
 * which lane the episode is *meant* to be served on.
 */
export async function resolveEpisodeVideoProvider(episodeId: string): Promise<string | null> {
  const episode = await getEpisodeRepository().getEpisodeById(episodeId);

  return episode?.videoProvider ?? null;
}
