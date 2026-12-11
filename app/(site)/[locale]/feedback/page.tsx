import Link from "next/link";
import { redirect } from "next/navigation";
import React from "react";

import { t } from "@/src/modules/experience/i18n";
import { FeedbackForm } from "@/src/modules/feedback/ui/feedback-form";

import { getFeedbackViewer } from "../../../feedback-session";
import { getLocaleFromParams } from "../../../i18n";

export const dynamic = "force-dynamic";

/**
 * The `/feedback` page: a category select, a message box and an optional contact email, with the
 * member's own email prefilled. The two informational cards point at real routes, and no admin queue
 * consumes submissions yet (`feedback-slice.md` §4).
 */
export default async function FeedbackPage({ params }: { params: Promise<{ locale: string }> }) {
  const viewer = await getFeedbackViewer();

  if (!viewer) {
    redirect("/auth?next=/feedback");
  }

  const locale = await getLocaleFromParams(params);

  return (
    <section className="space-y-8 max-w-4xl mx-auto">
      <header className="space-y-3">
        <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-primary">
          {t(locale, "settings.feedback.eyebrow")}
        </p>
        <h1 className="font-headline text-3xl font-extrabold text-on-surface">
          {t(locale, "settings.feedback.title")}
        </h1>
        <p className="max-w-2xl text-sm text-on-surface-variant leading-relaxed">
          {t(locale, "settings.feedback.lead")}
        </p>
      </header>

      <FeedbackForm
        initialEmail={viewer.user.email}
        labels={{
          statusDefault: t(locale, "settings.feedbackForm.statusDefault"),
          categoryLabel: t(locale, "settings.feedbackForm.categoryLabel"),
          categoryBug: t(locale, "settings.feedbackForm.categoryBug"),
          categoryFeature: t(locale, "settings.feedbackForm.categoryFeature"),
          categoryGeneral: t(locale, "settings.feedbackForm.categoryGeneral"),
          categoryAccuracy: t(locale, "settings.feedbackForm.categoryAccuracy"),
          messageLabel: t(locale, "settings.feedbackForm.messageLabel"),
          messagePlaceholder: t(locale, "settings.feedbackForm.messagePlaceholder"),
          emailLabel: t(locale, "settings.feedbackForm.emailLabel"),
          emailPlaceholder: t(locale, "settings.feedbackForm.emailPlaceholder"),
          sending: t(locale, "settings.feedbackForm.sending"),
          send: t(locale, "settings.feedbackForm.send"),
          note: t(locale, "settings.feedbackForm.note"),
          statusSuccess: t(locale, "settings.feedbackForm.statusSuccess"),
          error: t(locale, "settings.feedbackForm.error"),
        }}
      />

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="p-5 rounded-2xl bg-surface-container border border-outline-variant/25 space-y-2">
          <h3 className="font-headline text-base font-bold text-on-surface">
            {t(locale, "settings.feedback.helpNow.title")}
          </h3>
          <p className="text-sm text-on-surface-variant leading-relaxed">
            {t(locale, "settings.feedback.helpNow.body")}
          </p>
          <Link
            className="inline-flex items-center gap-1.5 text-xs font-bold text-primary hover:underline"
            href="/community"
          >
            {t(locale, "settings.feedback.helpNow.link")}
            <span className="material-symbols-outlined text-base">arrow_forward</span>
          </Link>
        </div>
        <div className="p-5 rounded-2xl bg-surface-container border border-outline-variant/25 space-y-2">
          <h3 className="font-headline text-base font-bold text-on-surface">
            {t(locale, "settings.feedback.helpExplore.title")}
          </h3>
          <p className="text-sm text-on-surface-variant leading-relaxed">
            {t(locale, "settings.feedback.helpExplore.body")}
          </p>
          <Link
            className="inline-flex items-center gap-1.5 text-xs font-bold text-primary hover:underline"
            href="/archive"
          >
            {t(locale, "settings.feedback.helpExplore.link")}
            <span className="material-symbols-outlined text-base">arrow_forward</span>
          </Link>
        </div>
      </div>
    </section>
  );
}
