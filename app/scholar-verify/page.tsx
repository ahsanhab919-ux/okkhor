import type { Metadata } from "next";
import Link from "next/link";
import React from "react";

import { WorkspaceShell } from "@/app/workspace-shell";
import { t, type Locale } from "@/src/modules/experience/i18n";
import { buildStepRailLabels } from "@/src/modules/experience/localize";
import type { VerificationStep } from "@/src/modules/experience/site-content";
import { Icon, StepRail } from "@/src/modules/experience/ui";
import { getMyApplication } from "@/src/modules/verification/application/verification-service";
import type {
  ScholarVerification,
  VerificationStatus,
} from "@/src/modules/verification/domain/verification-types";
import { VerificationForm } from "@/src/modules/verification/ui/verification-form";

import { getLocale } from "../i18n";
import { getVerificationViewer } from "../verification-session";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Scholar Verification | Okkhor",
};

/** The four verification stages in the active locale. */
function buildStepTitles(locale: Locale) {
  return [
    {
      title: t(locale, "identity.scholarVerify.step.identity.title"),
      description: t(locale, "identity.scholarVerify.step.identity.description"),
    },
    {
      title: t(locale, "identity.scholarVerify.step.credentials.title"),
      description: t(locale, "identity.scholarVerify.step.credentials.description"),
    },
    {
      title: t(locale, "identity.scholarVerify.step.specialization.title"),
      description: t(locale, "identity.scholarVerify.step.specialization.description"),
    },
    {
      title: t(locale, "identity.scholarVerify.step.verification.title"),
      description: t(locale, "identity.scholarVerify.step.verification.description"),
    },
  ];
}

const FACULTY_PRIVILEGES = [
  {
    icon: "book",
    titleKey: "identity.scholarVerify.privilegePublishingTitle",
    descriptionKey: "identity.scholarVerify.privilegePublishingDescription",
  },
  {
    icon: "calendar",
    titleKey: "identity.scholarVerify.privilegeClubTitle",
    descriptionKey: "identity.scholarVerify.privilegeClubDescription",
  },
  {
    icon: "scholar",
    titleKey: "identity.scholarVerify.privilegeStandingTitle",
    descriptionKey: "identity.scholarVerify.privilegeStandingDescription",
  },
] as const;

/** Derives the four-step rail from the real application state instead of static mocks. */
function buildSteps(status: VerificationStatus | undefined, locale: Locale): VerificationStep[] {
  const titles = buildStepTitles(locale);

  if (status === "approved") {
    return titles.map((step) => ({ ...step, status: "completed" }));
  }

  const activeIndex = status === undefined ? 0 : status === "draft" ? 1 : 3;
  const completedCount = status === undefined ? 0 : status === "draft" ? 1 : 3;

  return titles.map((step, index) => ({
    ...step,
    status: index < completedCount ? "completed" : index === activeIndex ? "active" : "upcoming",
  }));
}

/**
 * The Stitch "Faculty Privileges" contextual card shown beside the application form. Presentational
 * only: it describes what an approved scholar status unlocks, using only capabilities that already
 * exist in the product (`/studio`, journal-club sessions, the verified-scholar badge).
 */
function FacultyPrivileges({ locale }: { locale: Locale }) {
  return (
    <aside aria-labelledby="faculty-privileges-title" className="faculty-privileges">
      <div className="form-panel__header">
        <div>
          <h2 id="faculty-privileges-title">{t(locale, "identity.scholarVerify.privilegesTitle")}</h2>
          <p>{t(locale, "identity.scholarVerify.privilegesLead")}</p>
        </div>
      </div>

      <ul className="faculty-privileges__list">
        {FACULTY_PRIVILEGES.map((privilege) => (
          <li className="faculty-privileges__item" key={privilege.titleKey}>
            <Icon className="icon-sm" name={privilege.icon} />
            <div>
              <strong>{t(locale, privilege.titleKey)}</strong>
              <p>{t(locale, privilege.descriptionKey)}</p>
            </div>
          </li>
        ))}
      </ul>
    </aside>
  );
}

function FrozenApplication({ application, locale }: { application: ScholarVerification; locale: Locale }) {
  const approved = application.status === "approved";

  return (
    <div className="verification-main verification-main--embedded">
      <section className="verification-card">
        <p className="eyebrow eyebrow--blue">
          {t(locale, approved ? "identity.scholarVerify.approved" : "identity.scholarVerify.inReview")}
        </p>
        <h1>
          {t(locale, approved ? "identity.scholarVerify.completeTitle" : "identity.scholarVerify.submittedTitle")}
        </h1>
        <p className="verification-card__lead">
          {t(locale, approved ? "identity.scholarVerify.completeLead" : "identity.scholarVerify.reviewLead")}
        </p>

        {application.reviewNote ? (
          <section className="form-panel">
            <div className="form-panel__header">
              <div>
                <h2>{t(locale, "identity.scholarVerify.committeeNote")}</h2>
                <p>{application.reviewNote}</p>
              </div>
            </div>
          </section>
        ) : null}

        <section className="form-panel">
          <div className="form-panel__header">
            <div>
              <h2>{t(locale, "identity.scholarVerify.identityHeading")}</h2>
              <p>{application.displayName}</p>
            </div>
          </div>
        </section>

        <section className="form-panel">
          <div className="form-panel__header">
            <div>
              <h2>{t(locale, "identity.scholarVerify.academicDegrees")}</h2>
            </div>
          </div>
          {application.degrees.length === 0 ? (
            <p>{t(locale, "identity.scholarVerify.noDegrees")}</p>
          ) : (
            <ul>
              {application.degrees.map((degree, index) => (
                <li key={`degree-${index}`}>
                  {degree.degreeType} · {degree.institution} · {degree.year}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="form-panel">
          <div className="form-panel__header">
            <div>
              <h2>{t(locale, "identity.scholarVerify.professionalAffiliations")}</h2>
            </div>
          </div>
          {application.affiliations.length === 0 ? (
            <p>{t(locale, "identity.scholarVerify.noAffiliations")}</p>
          ) : (
            <ul>
              {application.affiliations.map((entry, index) => (
                <li key={`affiliation-${index}`}>
                  {entry.role} · {entry.organization} ·{" "}
                  {t(locale, "identity.scholarVerify.affiliationSince", { date: entry.since })}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="form-panel">
          <div className="form-panel__header">
            <div>
              <h2>{t(locale, "identity.scholarVerify.researchPortfolio")}</h2>
              <p>{application.portfolio || t(locale, "identity.scholarVerify.noPortfolio")}</p>
            </div>
          </div>
        </section>

        <section className="form-panel">
          <div className="form-panel__header">
            <div>
              <h2>{t(locale, "identity.scholarVerify.specializationHeading")}</h2>
              <p>
                {t(locale, "identity.scholarVerify.specializationsLabel")}{" "}
                {application.specializations.join(", ") || t(locale, "identity.scholarVerify.none")}
              </p>
              <p>
                {t(locale, "identity.scholarVerify.languagesLabel")}{" "}
                {application.languages.join(", ") || t(locale, "identity.scholarVerify.none")}
              </p>
            </div>
          </div>
        </section>
      </section>
    </div>
  );
}

export default async function ScholarVerifyPage() {
  const viewer = await getVerificationViewer();
  const locale = await getLocale();

  if (!viewer) {
    return (
      <WorkspaceShell
        eyebrow={t(locale, "identity.scholarVerify.eyebrow")}
        title={t(locale, "identity.scholarVerify.title")}
      >
        <section className="content-band" role="alert">
          <div className="section-heading">
            <div>
              <p className="eyebrow eyebrow--blue">{t(locale, "identity.scholarVerify.restrictedEyebrow")}</p>
              <h2>{t(locale, "identity.scholarVerify.gateTitle")}</h2>
            </div>
            <p>{t(locale, "identity.scholarVerify.gateLead")}</p>
          </div>
        </section>
      </WorkspaceShell>
    );
  }

  const application = (await getMyApplication(viewer.actor)) ?? null;
  const status = application?.status;
  const reviewable =
    application !== null && (application.status === "submitted" || application.status === "approved");
  const isAdmin = viewer.user.roles.includes("admin");

  return (
    <WorkspaceShell
      eyebrow={t(locale, "identity.scholarVerify.eyebrow")}
      title={t(locale, "identity.scholarVerify.title")}
    >
      {isAdmin ? (
        <div className="section-heading">
          <div />
          <Link className="inline-link" href="/admin-console/scholars">
            {t(locale, "identity.scholarVerify.openReviewQueue")}
          </Link>
        </div>
      ) : null}

      <div className="verification-shell verification-shell--embedded verification-shell--with-aside">
        <StepRail labels={buildStepRailLabels(locale)} steps={buildSteps(status, locale)} />

        {application && reviewable ? (
          <FrozenApplication application={application} locale={locale} />
        ) : (
          <VerificationForm application={application} defaultDisplayName={viewer.user.displayName} />
        )}

        <FacultyPrivileges locale={locale} />
      </div>
    </WorkspaceShell>
  );
}
