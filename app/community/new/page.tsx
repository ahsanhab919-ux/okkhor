import Link from "next/link";
import React from "react";

import { listDistinctCategories } from "@/src/modules/community/application/community-service";
import { ThreadForm, type ThreadFormLabels } from "@/src/modules/community/ui/thread-form";
import { t } from "@/src/modules/experience/i18n";

import { getLocale } from "../../i18n";

export const dynamic = "force-dynamic";

/** Resolves the create-thread island copy for the composer page, server-side. */
function buildThreadFormLabels(locale: Awaited<ReturnType<typeof getLocale>>): ThreadFormLabels {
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
 * The new-thread page, aligned to the Stitch "Create Discussion Thread" screen. The suggested
 * categories come from the live category index, so the chips match the domains already in use
 * rather than a fixed list.
 */
export default async function CommunityNewThreadPage() {
  const categories = await listDistinctCategories();
  const suggestedCategories = categories.slice(0, 5).map((entry) => entry.category);
  const locale = await getLocale();

  return (
    <div className="composer-page">
      <section className="community-hero">
        <div>
          <h2 className="community-hero__title">{t(locale, "community.new.title")}</h2>
          <p className="community-hero__lead">{t(locale, "community.new.lead")}</p>
        </div>
        <Link className="inline-link" href="/community">
          {t(locale, "community.back")}
        </Link>
      </section>

      <ThreadForm labels={buildThreadFormLabels(locale)} suggestedCategories={suggestedCategories} />
    </div>
  );
}
