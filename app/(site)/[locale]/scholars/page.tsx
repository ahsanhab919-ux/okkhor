import { listPublishedItems } from "@/src/modules/content/application/content-service";
import {
  ScholarsDirectoryScreen,
  type ScholarDirectoryCard,
} from "@/src/modules/experience/ui/consumer";
import { listVerifiedScholars } from "@/src/modules/identity/application/auth-service";

import { getLocaleFromParams } from "../../../i18n";
import { ConsumerShellServer } from "../../../consumer-shell-server";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Scholars & Experts Directory · Okkhor",
  description: "Explore verified researchers and editorial fellows publishing on Okkhor.",
};

function initialsOf(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? "")
      .join("") || "?"
  );
}

export default async function ScholarsDirectoryPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const locale = await getLocaleFromParams(params);
  const [scholars, publishedPage] = await Promise.all([
    listVerifiedScholars(),
    listPublishedItems({ limit: 50 }),
  ]);
  const published = publishedPage.items;

  const countsByAuthor = new Map<string, number>();
  const tagsByAuthor = new Map<string, Set<string>>();

  for (const item of published) {
    if (!item.authorId) {
      continue;
    }

    countsByAuthor.set(item.authorId, (countsByAuthor.get(item.authorId) ?? 0) + 1);
    const set = tagsByAuthor.get(item.authorId) ?? new Set<string>();
    for (const tag of item.tags) {
      set.add(tag);
    }
    tagsByAuthor.set(item.authorId, set);
  }

  const cards: ScholarDirectoryCard[] = scholars
    .map((scholar) => ({
      id: scholar.id,
      displayName: scholar.displayName,
      initials: initialsOf(scholar.displayName),
      roles: [...scholar.roles],
      joinedAt: scholar.createdAt,
      publishedCount: countsByAuthor.get(scholar.id) ?? 0,
      topics: Array.from(tagsByAuthor.get(scholar.id) ?? []),
    }))
    .sort((a, b) => b.publishedCount - a.publishedCount || a.displayName.localeCompare(b.displayName));

  return (
    <ConsumerShellServer locale={locale}>
      <ScholarsDirectoryScreen scholars={cards} />
    </ConsumerShellServer>
  );
}
