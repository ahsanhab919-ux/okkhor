import { listDistinctCategories } from "@/src/modules/community/application/community-service";
import {
  CommunityComposerScreen,
  type CommunityComposerFormLabels,
} from "@/src/modules/experience/ui/consumer";
import { t, type Locale } from "@/src/modules/experience/i18n";

import { getLocaleFromParams } from "../../../../i18n";
import { ConsumerShellServer } from "../../../../consumer-shell-server";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Start a Discussion · Okkhor",
  description: "Open a new discussion thread with the Okkhor community.",
};

/** Resolves the create-thread composer copy for the active locale, server-side (`ADR-002`). */
function buildFormLabels(locale: Locale): CommunityComposerFormLabels {
  return {
    title: t(locale, "community.form.title"),
    titlePlaceholder: t(locale, "community.form.titlePlaceholder"),
    category: t(locale, "community.form.category"),
    categoryAria: t(locale, "community.form.categoryAria"),
    suggestedAria: t(locale, "community.form.suggestedAria"),
    categoryPlaceholder: t(locale, "community.form.categoryPlaceholder"),
    body: t(locale, "community.form.body"),
    bodyPlaceholder: t(locale, "community.form.bodyPlaceholder"),
    cancel: t(locale, "community.form.cancel"),
    posting: t(locale, "community.form.posting"),
    post: t(locale, "community.form.post"),
    error: t(locale, "community.form.error"),
  };
}

/**
 * The new-thread page, in the `okhor-new` consumer shell. The suggested categories come from the live
 * category index, so the chips match the domains already in use rather than a fixed list. The island
 * posts to the unchanged `POST /api/community/threads`.
 */
export default async function CommunityNewThreadPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const [categories, locale] = await Promise.all([
    listDistinctCategories(),
    getLocaleFromParams(params),
  ]);
  const suggestedCategories = categories.slice(0, 5).map((entry) => entry.category);

  return (
    <ConsumerShellServer locale={locale}>
      <CommunityComposerScreen
        backLabel={t(locale, "community.back")}
        labels={buildFormLabels(locale)}
        suggestedCategories={suggestedCategories}
      />
    </ConsumerShellServer>
  );
}
