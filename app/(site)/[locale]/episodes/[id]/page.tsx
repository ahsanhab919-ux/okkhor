import { permanentRedirect } from "next/navigation";

import { getPublishedEpisode } from "@/src/modules/episodes/application/episode-service";
import { localizePath } from "@/src/modules/platform/domain/locale-path";

import { getLocaleFromParams } from "../../../../i18n";

export const dynamic = "force-dynamic";

/**
 * The `/episodes/{id}` player is retired in favour of `/archive/{id}`, which is keyed by the
 * monograph id the catalog links. This shim resolves the episode and forwards to that title page so
 * an old deep link still lands on a playable page instead of a 404. Both the success and the
 * fallback target are localized to the visitor's language.
 *
 * It is a permanent (308) redirect because the retirement is final, and it needs no `loading.tsx`
 * fallback above it: the segment has none, so the redirect commits as a real 3xx instead of a
 * streamed `200` that swaps the URL client-side.
 */
export default async function EpisodePlayerPage({
  params,
}: {
  params: Promise<{ id: string; locale: string }>;
}) {
  const { id } = await params;
  const locale = await getLocaleFromParams(params);

  let target = localizePath(locale, "/archive");

  try {
    const episode = await getPublishedEpisode(id);
    target = localizePath(locale, `/archive/${episode.researchItemId}`);
  } catch {
    target = localizePath(locale, "/archive");
  }

  permanentRedirect(target);
}
