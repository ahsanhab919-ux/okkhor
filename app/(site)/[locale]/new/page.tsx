import { listPublishedItems } from "@/src/modules/content/application/content-service";
import { listPublishedEpisodes } from "@/src/modules/episodes/application/episode-service";
import { resolveResearchCover } from "@/src/modules/experience/ui/consumer/cover-art";
import {
  NewReleasesScreen,
  type NewReleaseItem,
  type UpcomingSessionItem,
} from "@/src/modules/experience/ui/consumer/new-releases-screen";
import { listSavedItems } from "@/src/modules/library/application/library-service";
import { listSessions } from "@/src/modules/sessions/application/session-service";

import { ConsumerShellServer } from "../../../consumer-shell-server";
import { getLocaleFromParams } from "../../../i18n";
import { getSettingsViewer } from "../../../settings-session";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "New & Upcoming · Okkhor",
  description: "Newly published bilingual research episodes, Top 10 monographs, and upcoming live sessions.",
};

export default async function NewReleasesPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const locale = await getLocaleFromParams(params);
  const [viewer, publishedPage, episodePage, rawSessions] = await Promise.all([
    getSettingsViewer(),
    listPublishedItems({ limit: 24 }),
    listPublishedEpisodes({ limit: 40 }),
    listSessions({ limit: 12 }).catch(() => []),
  ]);

  const savedRows = viewer
    ? await listSavedItems({ id: viewer.user.id, roles: viewer.user.roles }, { limit: 50 }).catch(
        () => [],
      )
    : [];
  const savedSet = new Set(savedRows.map((row) => row.itemId));
  const episodeByItem = new Map(
    episodePage.episodes.map((ep) => [ep.researchItemId, ep]),
  );

  const items: NewReleaseItem[] = publishedPage.items.map((item) => {
    const ep = episodeByItem.get(item.id);
    return {
      id: item.id,
      title: item.title,
      summary: item.abstract || item.summaryBn,
      discipline: item.tags[0] ?? "Archive",
      publishedAt: item.publishedAt ?? item.createdAt,
      posterSrc: resolveResearchCover(item),
      durationSeconds: ep?.durationSeconds,
      accessLevel: ep?.accessLevel,
      saved: savedSet.has(item.id),
    };
  });

  const sessions: UpcomingSessionItem[] = rawSessions
    .filter((session) => session.status === "scheduled")
    .map((session) => ({
      id: session.id,
      title: session.title,
      startsAt: session.scheduledAt,
      hostName: session.location || "Okkhor Live Session",
      status: session.status,
    }));

  return (
    <ConsumerShellServer locale={locale}>
      <NewReleasesScreen
        isAuthenticated={Boolean(viewer)}
        items={items}
        locale={locale}
        sessions={sessions}
      />
    </ConsumerShellServer>
  );
}
