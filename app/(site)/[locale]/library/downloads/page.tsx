import { redirect } from "next/navigation";

import { getPublishedItemsByIds } from "@/src/modules/content/application/content-service";
import { resolveResearchCover } from "@/src/modules/experience/ui/consumer/cover-art";
import {
  DownloadsScreen,
  type DownloadableMonograph,
} from "@/src/modules/experience/ui/consumer/library/downloads-screen";
import { getUserProfilesByIds } from "@/src/modules/identity/application/auth-service";
import { listSavedItems } from "@/src/modules/library/application/library-service";
import { getMembershipState } from "@/src/modules/membership/application/membership-service";
import { resolveTierPolicy } from "@/src/modules/membership/domain/membership-tiers";
import { localizePath } from "@/src/modules/platform/domain/locale-path";

import { ConsumerShellServer } from "../../../../consumer-shell-server";
import { getLocaleFromParams } from "../../../../i18n";
import { getSettingsViewer } from "../../../../settings-session";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Downloads · Okkhor",
  description: "Manage offline-ready monographs and citations within your membership download quota.",
};

export default async function LibraryDownloadsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const locale = await getLocaleFromParams(params);
  const viewer = await getSettingsViewer();

  if (!viewer) {
    redirect(`/auth?next=${encodeURIComponent(localizePath(locale, "/library/downloads"))}`);
  }

  const [membership, saves] = await Promise.all([
    getMembershipState(viewer.user.id),
    listSavedItems({ id: viewer.user.id, roles: viewer.user.roles }, { limit: 30 }),
  ]);

  const activeTier = membership?.status === "active" ? membership.tier : undefined;
  const policy = resolveTierPolicy(activeTier);
  const planName =
    activeTier === "premium"
      ? "Premium"
      : activeTier === "standard"
        ? "Standard"
        : activeTier === "mobile"
          ? "Mobile"
          : "Free Archive";

  const published =
    saves.length > 0 ? await getPublishedItemsByIds(saves.map((s) => s.itemId)) : [];
  const authorIds = published
    .map((item) => item.authorId)
    .filter((id): id is string => Boolean(id));
  const profiles = authorIds.length > 0 ? await getUserProfilesByIds(authorIds) : [];
  const authorMap = new Map(profiles.map((p) => [p.id, p.displayName]));

  const items: DownloadableMonograph[] = published.map((item) => ({
    id: item.id,
    title: item.title,
    abstract: item.abstract,
    summaryBn: item.summaryBn,
    authorName: (item.authorId && authorMap.get(item.authorId)) || "Okkhor Editorial Fellow",
    tags: item.tags,
    publishedAt: item.publishedAt ?? item.createdAt,
    posterSrc: resolveResearchCover(item),
    sourceUrl: item.sourceUrl,
  }));

  return (
    <ConsumerShellServer locale={locale}>
      <DownloadsScreen
        items={items}
        locale={locale}
        maxDownloads={policy.maxDownloads}
        planName={planName}
        userId={viewer.user.id}
      />
    </ConsumerShellServer>
  );
}
