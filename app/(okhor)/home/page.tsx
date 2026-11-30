import { redirect } from "next/navigation";

import { listThreads } from "@/src/modules/community/application/community-service";
import { listPublishedItems } from "@/src/modules/content/application/content-service";
import {
  ConsumerHomeScreen,
  type ArchiveCardItem,
  type HomeSessionItem,
  type HomeThreadItem,
} from "@/src/modules/experience/ui/consumer";
import { getUserProfilesByIds } from "@/src/modules/identity/application/auth-service";
import { listSavedItems } from "@/src/modules/library/application/library-service";
import { listSessions } from "@/src/modules/sessions/application/session-service";

import { getSettingsViewer } from "../../settings-session";

import { ConsumerShellServer } from "../consumer-shell-server";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Home · Okkhor",
  description: "Your personalized Okkhor research comprehension desk.",
};

export default async function HomeScreenPage() {
  const viewer = await getSettingsViewer();

  if (!viewer) {
    redirect("/auth?next=%2Fhome");
  }

  const [publishedPage, savedRows, sessions, threadPage] = await Promise.all([
    listPublishedItems({ limit: 30 }),
    listSavedItems({ id: viewer.user.id, roles: viewer.user.roles }, { limit: 20 }),
    listSessions({ limit: 10 }),
    listThreads({ limit: 8, sort: "trending" }),
  ]);
  const published = publishedPage.items;

  const authorIds = published
    .map((item) => item.authorId)
    .filter((id): id is string => Boolean(id));
  const profiles = authorIds.length > 0 ? await getUserProfilesByIds(authorIds) : [];
  const authorMap = new Map(profiles.map((p) => [p.id, p.displayName]));

  const latestItems: ArchiveCardItem[] = published.map((item) => ({
    id: item.id,
    title: item.title,
    abstract: item.abstract,
    summaryBn: item.summaryBn,
    tags: item.tags,
    sourceLanguage: item.sourceLanguage,
    authorId: item.authorId,
    authorName: (item.authorId && authorMap.get(item.authorId)) || "Okkhor Editorial Fellow",
    publishedAt: item.publishedAt ?? item.createdAt,
    sourceUrl: item.sourceUrl,
  }));

  const byId = new Map(latestItems.map((item) => [item.id, item]));
  const savedItems = savedRows
    .map((row) => byId.get(row.itemId))
    .filter((item): item is ArchiveCardItem => Boolean(item));

  const sessionRows: HomeSessionItem[] = sessions.map((session) => ({
    id: session.id,
    title: session.title,
    scheduledAt: session.scheduledAt,
    goingCount: session.goingCount,
  }));

  const threadRows: HomeThreadItem[] = threadPage.threads.map((thread) => ({
    id: thread.id,
    title: thread.title,
    category: thread.category,
    replyCount: thread.replyCount,
    score: thread.score,
  }));

  return (
    <ConsumerShellServer>
      <ConsumerHomeScreen
        latestItems={latestItems}
        roles={viewer.user.roles}
        savedItems={savedItems}
        sessions={sessionRows}
        threads={threadRows}
        viewerName={viewer.user.displayName}
      />
    </ConsumerShellServer>
  );
}
