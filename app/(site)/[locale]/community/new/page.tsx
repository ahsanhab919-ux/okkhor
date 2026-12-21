import { listDistinctCategories } from "@/src/modules/community/application/community-service";
import {
  CommunityComposerScreen,
  type CommunityComposerFormLabels,
} from "@/src/modules/experience/ui/consumer/community/community-composer-screen";
import { SignInGateCard } from "@/src/modules/experience/ui/consumer/sign-in-gate-card";
import { t, type Locale } from "@/src/modules/experience/i18n";

import { getLocaleFromParams } from "../../../../i18n";
import { getCommunityViewer } from "../../../../community-session";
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
 * The new-thread page, in the `okhor-new` consumer shell. Starting a thread is a write, so a guest is
 * asked to sign in here — before typing — rather than failing on submit (the single-door gate).
 * The suggested categories come from the live category index, so the chips match the domains already
 * in use rather than a fixed list. The island posts to the unchanged `POST /api/community/threads`.
 */
export default async function CommunityNewThreadPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const [categories, locale, viewer] = await Promise.all([
    listDistinctCategories(),
    getLocaleFromParams(params),
    getCommunityViewer(),
  ]);
  const suggestedCategories = categories.slice(0, 5).map((entry) => entry.category);

  return (
    <ConsumerShellServer locale={locale}>
      {viewer ? (
        <CommunityComposerScreen
          backLabel={t(locale, "community.back")}
          heroEyebrow={t(locale, "layout.community.eyebrow")}
          heroLead={t(locale, "community.new.lead")}
          heroTitle={t(locale, "community.new.title")}
          labels={buildFormLabels(locale)}
          suggestedCategories={suggestedCategories}
        />
      ) : (
        <div className="flex items-center justify-center py-16">
          <SignInGateCard
            eyebrow={t(locale, "community.gate.newThread.eyebrow")}
            lead={t(locale, "community.gate.newThread.lead")}
            next="/community/new"
            signInLabel={t(locale, "chrome.signIn")}
            title={t(locale, "community.gate.newThread.title")}
          />
        </div>
      )}
    </ConsumerShellServer>
  );
}
