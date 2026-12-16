import { permanentRedirect, redirect } from "next/navigation";

import { getPublishedEpisode } from "@/src/modules/episodes/application/episode-service";
import { localizePath } from "@/src/modules/platform/domain/locale-path";

import { getLocaleFromParams } from "../../../../i18n";

export const dynamic = "force-dynamic";

/**
 * The `/episodes/{id}` player is retired in favour of `/archive/{id}`, which is keyed by the
 * monograph id the catalog links. This shim resolves the episode and forwards to that title page so
 * an old deep link still lands on a playable page instead of a 404. The target is localized to the
 * visitor's language.
 *
 * Only a **resolved** episode earns the permanent (308) redirect: the retirement is final, but a
 * lookup that failed — a transient error, a removed episode, or one not published yet — must not be
 * cached as permanent, or the URL stays pinned to the catalogue after the title is available again.
 * That path is a temporary (307) redirect, so the next request resolves from scratch.
 */
export default async function EpisodePlayerPage({
  params,
}: {
  params: Promise<{ id: string; locale: string }>;
}) {
  const { id } = await params;
  const locale = await getLocaleFromParams(params);

  let researchItemId: string | undefined;

  try {
    const episode = await getPublishedEpisode(id);
    researchItemId = episode.researchItemId;
  } catch {
    researchItemId = undefined;
  }

  if (researchItemId) {
    permanentRedirect(localizePath(locale, `/archive/${researchItemId}`));
  }

  redirect(localizePath(locale, "/archive"));
}
