import type { Metadata } from "next";
import Link from "next/link";
import React from "react";

import { t, type Locale } from "@/src/modules/experience/i18n";
import { buildStepRailLabels } from "@/src/modules/experience/localize";
import type { VerificationStep } from "@/src/modules/experience/site-content";
import { getMyApplication } from "@/src/modules/verification/application/verification-service";
import type {
  ScholarVerification,
  VerificationStatus,
} from "@/src/modules/verification/domain/verification-types";
import { VerificationForm } from "@/src/modules/verification/ui/verification-form";

import { getLocaleFromParams } from "../../../i18n";
import { getVerificationViewer } from "../../../verification-session";
import { ConsumerShellServer } from "../../../consumer-shell-server";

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
    icon: "menu_book",
    titleKey: "identity.scholarVerify.privilegePublishingTitle",
    descriptionKey: "identity.scholarVerify.privilegePublishingDescription",
  },
  {
    icon: "event",
    titleKey: "identity.scholarVerify.privilegeClubTitle",
    descriptionKey: "identity.scholarVerify.privilegeClubDescription",
  },
  {
    icon: "school",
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

const RAIL_ICON: Record<VerificationStep["status"], string> = {
  completed: "check_circle",
  active: "pending",
  upcoming: "radio_button_unchecked",
};

/** The four-stage verification rail, rendered in okhor utilities. */
function VerificationRail({ steps, locale }: { steps: VerificationStep[]; locale: Locale }) {
  const labels = buildStepRailLabels(locale);
  const total = steps.length;
  const activeIndex = steps.findIndex((step) => step.status === "active");
  const completedCount = steps.filter((step) => step.status === "completed").length;
  const reachedCount = completedCount + (activeIndex === -1 ? 0 : 1);
  const currentStep = activeIndex === -1 ? total : activeIndex + 1;
  const progress = total === 0 ? 0 : Math.round((reachedCount / total) * 100);

  return (
    <aside className="rounded-2xl bg-surface-container border border-outline-variant/25 p-6 space-y-5">
      <div className="space-y-1.5">
        <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-primary">{labels.eyebrow}</p>
        <h2 className="font-headline text-lg font-bold text-on-surface">{labels.title}</h2>
      </div>

      <p className="text-sm text-on-surface-variant leading-relaxed">{labels.summary}</p>

      <ol className="space-y-3">
        {steps.map((step) => (
          <li
            className={`flex gap-3 ${step.status === "upcoming" ? "opacity-60" : ""}`}
            key={step.title}
          >
            <span
              aria-hidden="true"
              className={`material-symbols-outlined text-xl ${
                step.status === "completed"
                  ? "text-primary"
                  : step.status === "active"
                    ? "text-tertiary"
                    : "text-outline"
              }`}
            >
              {RAIL_ICON[step.status]}
            </span>
            <div className="space-y-0.5">
              <strong className="block text-sm font-bold text-on-surface">{step.title}</strong>
              <p className="text-xs text-on-surface-variant leading-relaxed">{step.description}</p>
            </div>
          </li>
        ))}
      </ol>

      <div className="space-y-2 pt-1">
        <p className="text-[11px] font-bold uppercase tracking-widest text-outline">
          {labels.currentProgress}
        </p>
        <div
          aria-label={labels.progressAria}
          aria-valuemax={100}
          aria-valuemin={0}
          aria-valuenow={progress}
          className="h-2 w-full rounded-full bg-surface-container-high overflow-hidden"
          role="progressbar"
        >
          <span
            className="block h-full rounded-full bg-gradient-to-r from-primary-container to-primary"
            style={{ width: `${progress}%` }}
          />
        </div>
        <p className="text-xs text-on-surface-variant">
          {labels.progress
            .replace("{current}", String(currentStep))
            .replace("{total}", String(total))
            .replace("{percent}", String(progress))}
        </p>
      </div>
    </aside>
  );
}

/**
 * The "Faculty Privileges" contextual card shown beside the application form. Presentational only:
 * it describes what an approved scholar status unlocks, using only capabilities that already exist
 * in the product (`/studio`, journal-club sessions, the verified-scholar badge).
 */
function FacultyPrivileges({ locale }: { locale: Locale }) {
  return (
    <aside
      aria-labelledby="faculty-privileges-title"
      className="rounded-2xl bg-surface-container border border-outline-variant/25 p-6 space-y-4"
    >
      <div className="space-y-1.5">
        <h2 id="faculty-privileges-title" className="font-headline text-lg font-bold text-on-surface">
          {t(locale, "identity.scholarVerify.privilegesTitle")}
        </h2>
        <p className="text-sm text-on-surface-variant leading-relaxed">
          {t(locale, "identity.scholarVerify.privilegesLead")}
        </p>
      </div>

      <ul className="space-y-3">
        {FACULTY_PRIVILEGES.map((privilege) => (
          <li className="flex gap-3" key={privilege.titleKey}>
            <span className="material-symbols-outlined text-primary text-xl" aria-hidden="true">
              {privilege.icon}
            </span>
            <div className="space-y-0.5">
              <strong className="block text-sm font-bold text-on-surface">
                {t(locale, privilege.titleKey)}
              </strong>
              <p className="text-xs text-on-surface-variant leading-relaxed">
                {t(locale, privilege.descriptionKey)}
              </p>
            </div>
          </li>
        ))}
      </ul>
    </aside>
  );
}

/** A read-only review panel used by the frozen (already submitted) application view. */
function ReadonlyPanel({ heading, children }: { heading: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl bg-surface-container border border-outline-variant/25 p-6 space-y-2">
      <h2 className="font-headline text-base font-bold text-on-surface">{heading}</h2>
      {children}
    </section>
  );
}

function FrozenApplication({ application, locale }: { application: ScholarVerification; locale: Locale }) {
  const approved = application.status === "approved";

  return (
    <div className="space-y-4">
      <section className="rounded-2xl bg-surface-container border border-outline-variant/25 p-6 sm:p-8 space-y-3">
        <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-primary">
          {t(locale, approved ? "identity.scholarVerify.approved" : "identity.scholarVerify.inReview")}
        </p>
        <h1 className="font-headline text-2xl font-extrabold text-on-surface">
          {t(locale, approved ? "identity.scholarVerify.completeTitle" : "identity.scholarVerify.submittedTitle")}
        </h1>
        <p className="text-sm text-on-surface-variant leading-relaxed">
          {t(locale, approved ? "identity.scholarVerify.completeLead" : "identity.scholarVerify.reviewLead")}
        </p>
      </section>

      {application.reviewNote ? (
        <ReadonlyPanel heading={t(locale, "identity.scholarVerify.committeeNote")}>
          <p className="text-sm text-on-surface-variant leading-relaxed">{application.reviewNote}</p>
        </ReadonlyPanel>
      ) : null}

      <ReadonlyPanel heading={t(locale, "identity.scholarVerify.identityHeading")}>
        <p className="text-sm text-on-surface-variant leading-relaxed">{application.displayName}</p>
      </ReadonlyPanel>

      <ReadonlyPanel heading={t(locale, "identity.scholarVerify.academicDegrees")}>
        {application.degrees.length === 0 ? (
          <p className="text-sm text-on-surface-variant leading-relaxed">
            {t(locale, "identity.scholarVerify.noDegrees")}
          </p>
        ) : (
          <ul className="space-y-1 text-sm text-on-surface-variant">
            {application.degrees.map((degree, index) => (
              <li key={`degree-${index}`}>
                {degree.degreeType} · {degree.institution} · {degree.year}
              </li>
            ))}
          </ul>
        )}
      </ReadonlyPanel>

      <ReadonlyPanel heading={t(locale, "identity.scholarVerify.professionalAffiliations")}>
        {application.affiliations.length === 0 ? (
          <p className="text-sm text-on-surface-variant leading-relaxed">
            {t(locale, "identity.scholarVerify.noAffiliations")}
          </p>
        ) : (
          <ul className="space-y-1 text-sm text-on-surface-variant">
            {application.affiliations.map((entry, index) => (
              <li key={`affiliation-${index}`}>
                {entry.role} · {entry.organization} ·{" "}
                {t(locale, "identity.scholarVerify.affiliationSince", { date: entry.since })}
              </li>
            ))}
          </ul>
        )}
      </ReadonlyPanel>

      <ReadonlyPanel heading={t(locale, "identity.scholarVerify.researchPortfolio")}>
        <p className="text-sm text-on-surface-variant leading-relaxed">
          {application.portfolio || t(locale, "identity.scholarVerify.noPortfolio")}
        </p>
      </ReadonlyPanel>

      <ReadonlyPanel heading={t(locale, "identity.scholarVerify.specializationHeading")}>
        <p className="text-sm text-on-surface-variant leading-relaxed">
          {t(locale, "identity.scholarVerify.specializationsLabel")}{" "}
          {application.specializations.join(", ") || t(locale, "identity.scholarVerify.none")}
        </p>
        <p className="text-sm text-on-surface-variant leading-relaxed">
          {t(locale, "identity.scholarVerify.languagesLabel")}{" "}
          {application.languages.join(", ") || t(locale, "identity.scholarVerify.none")}
        </p>
      </ReadonlyPanel>
    </div>
  );
}

export default async function ScholarVerifyPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const viewer = await getVerificationViewer();
  const locale = await getLocaleFromParams(params);

  if (!viewer) {
    return (
      <div className="okhor-shell min-h-screen bg-surface text-on-surface flex items-center justify-center p-6">
        <section
          role="alert"
          className="max-w-lg w-full p-8 rounded-2xl bg-surface-container border border-outline-variant/25 shadow-xl space-y-4"
        >
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-primary/15 text-primary text-[11px] font-bold uppercase tracking-wider">
            <span className="material-symbols-outlined text-sm">lock</span>
            {t(locale, "identity.scholarVerify.restrictedEyebrow")}
          </span>
          <h1 className="font-headline text-2xl font-extrabold text-on-surface">
            {t(locale, "identity.scholarVerify.gateTitle")}
          </h1>
          <p className="text-sm text-on-surface-variant leading-relaxed">
            {t(locale, "identity.scholarVerify.gateLead")}
          </p>
          <div className="pt-2">
            <Link
              href="/auth?next=%2Fscholar-verify"
              className="inline-flex px-4 py-2.5 rounded-xl bg-gradient-to-br from-primary-container to-primary text-on-primary-container text-xs font-bold shadow-md shadow-primary/15"
            >
              {t(locale, "chrome.signIn")}
            </Link>
          </div>
        </section>
      </div>
    );
  }

  const application = (await getMyApplication(viewer.actor)) ?? null;
  const status = application?.status;
  const reviewable =
    application !== null && (application.status === "submitted" || application.status === "approved");
  const isAdmin = viewer.user.roles.includes("admin");

  return (
    <ConsumerShellServer locale={locale}>
      <section className="space-y-6">
        <header className="space-y-2">
          <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-primary">
            {t(locale, "identity.scholarVerify.eyebrow")}
          </p>
          <h1 className="font-headline text-3xl font-extrabold text-on-surface">
            {t(locale, "identity.scholarVerify.title")}
          </h1>
        </header>

        {isAdmin ? (
          <div className="flex justify-end">
            <Link
              className="inline-flex items-center gap-1.5 text-xs font-bold text-primary hover:underline"
              href="/admin-console/scholars"
            >
              {t(locale, "identity.scholarVerify.openReviewQueue")}
              <span className="material-symbols-outlined text-base">arrow_forward</span>
            </Link>
          </div>
        ) : null}

        <div className="grid gap-8 items-start lg:grid-cols-[260px_minmax(0,1fr)_300px]">
          <VerificationRail steps={buildSteps(status, locale)} locale={locale} />

          {application && reviewable ? (
            <FrozenApplication application={application} locale={locale} />
          ) : (
            <VerificationForm application={application} defaultDisplayName={viewer.user.displayName} />
          )}

          <FacultyPrivileges locale={locale} />
        </div>
      </section>
    </ConsumerShellServer>
  );
}
