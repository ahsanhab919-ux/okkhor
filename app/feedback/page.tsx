import Link from "next/link";
import { redirect } from "next/navigation";
import React from "react";

import { t } from "@/src/modules/experience/i18n";
import { FeedbackForm } from "@/src/modules/feedback/ui/feedback-form";

import { getFeedbackViewer } from "../feedback-session";
import { getLocale } from "../i18n";

export const dynamic = "force-dynamic";

/**
 * The `/feedback` page, aligned to the Stitch "Share Your Thoughts" screen: a category select, a
 * message box and an optional contact email, with the member's own email prefilled. The two
 * informational cards point at real routes, and no admin queue consumes submissions yet
 * (`feedback-slice.md` §4).
 */
export default async function FeedbackPage() {
  const viewer = await getFeedbackViewer();

  if (!viewer) {
    redirect("/auth?next=/feedback");
  }

  const locale = await getLocale();

  return (
    <section className="content-band feedback-page">
      <div className="section-heading">
        <div>
          <p className="eyebrow eyebrow--blue">{t(locale, "settings.feedback.eyebrow")}</p>
          <h2>{t(locale, "settings.feedback.title")}</h2>
        </div>
        <p>{t(locale, "settings.feedback.lead")}</p>
      </div>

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

      <div className="feedback-help">
        <div className="feedback-help__card">
          <h3>{t(locale, "settings.feedback.helpNow.title")}</h3>
          <p>{t(locale, "settings.feedback.helpNow.body")}</p>
          <Link className="feedback-help__link" href="/community">
            {t(locale, "settings.feedback.helpNow.link")}
          </Link>
        </div>
        <div className="feedback-help__card">
          <h3>{t(locale, "settings.feedback.helpExplore.title")}</h3>
          <p>{t(locale, "settings.feedback.helpExplore.body")}</p>
          <Link className="feedback-help__link" href="/archive">
            {t(locale, "settings.feedback.helpExplore.link")}
          </Link>
        </div>
      </div>
    </section>
  );
}
