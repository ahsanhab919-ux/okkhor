import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import React, { cache } from "react";

import { hasScope } from "@/src/modules/identity/domain/staff-authorization";
import { getApplicationForReview } from "@/src/modules/verification/application/verification-service";
import { VerificationError } from "@/src/modules/verification/domain/verification-errors";
import { VerificationDecisionForm } from "@/src/modules/verification/ui/verification-review";

import { getSettingsViewer } from "../../../../settings-session";

export const dynamic = "force-dynamic";

type AdminConsoleScholarDetailPageProps = {
  params: Promise<{ id: string }>;
};

const loadViewer = cache(getSettingsViewer);
const loadApplication = cache(getApplicationForReview);

export async function generateMetadata({
  params,
}: AdminConsoleScholarDetailPageProps): Promise<Metadata> {
  const { id } = await params;
  const viewer = await loadViewer();

  if (!viewer || !hasScope(viewer.claims, "scholar-review")) {
    return { title: "Admin Console · Okkhor" };
  }

  try {
    const application = await loadApplication(
      { id: viewer.user.id, roles: viewer.user.roles, claims: viewer.claims },
      id,
    );
    return { title: `${application.displayName} · Admin Console` };
  } catch {
    return { title: "Admin Console · Okkhor" };
  }
}

/**
 * The console's scholar-verification detail (`/admin-console/scholars/[id]`), the
 * surviving-console port of the retired `/admin/verifications/[id]`. It renders the submitted
 * credentials beside the approve / reject decision island, inside the `okhor-new` Admin Console
 * shell.
 */
export default async function AdminConsoleScholarDetailPage({
  params,
}: AdminConsoleScholarDetailPageProps) {
  const { id } = await params;
  const viewer = await loadViewer();

  if (!viewer) {
    redirect("/auth?next=%2Fadmin-console");
  }

  if (!hasScope(viewer.claims, "scholar-review")) {
    redirect("/admin-console");
  }

  const application = await loadApplication(
    { id: viewer.user.id, roles: viewer.user.roles, claims: viewer.claims },
    id,
  ).catch((error: unknown) => {
    if (error instanceof VerificationError && error.code === "VERIFICATION_APPLICATION_NOT_FOUND") {
      notFound();
    }

    throw error;
  });

  const reviewable = application.status === "submitted";

  return (
    <>
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full bg-primary/15 text-primary text-[11px] font-bold uppercase">
              {application.status}
            </span>
          </div>
          <h1 className="font-headline text-2xl sm:text-3xl font-extrabold tracking-tight text-on-surface mt-1.5">
            {application.displayName}
          </h1>
          <p className="text-sm text-on-surface-variant mt-1">
            Review the scholar credentials, then approve to grant author privileges or reject with a
            note.
          </p>
        </div>
        <Link
          href="/admin-console/scholars"
          className="text-xs font-bold text-primary hover:underline self-start md:self-auto"
        >
          Back to the queue
        </Link>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="space-y-4">
          <section className="p-5 rounded-2xl bg-surface-container border border-outline-variant/20">
            <h2 className="font-headline font-bold text-base text-on-surface">Academic Degrees</h2>
            {application.degrees.length === 0 ? (
              <p className="text-sm text-on-surface-variant mt-2">No degrees recorded.</p>
            ) : (
              <ul className="mt-3 space-y-2">
                {application.degrees.map((degree, index) => (
                  <li key={`degree-${index}`} className="text-sm text-on-surface">
                    <span className="font-semibold">{degree.degreeType}</span>
                    {" · "}
                    {degree.institution}
                    {" · "}
                    {degree.year}
                    {degree.evidenceUrl ? (
                      <>
                        {" · "}
                        <a
                          className="text-primary hover:underline"
                          href={degree.evidenceUrl}
                          rel="noreferrer"
                          target="_blank"
                        >
                          Evidence
                        </a>
                      </>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="p-5 rounded-2xl bg-surface-container border border-outline-variant/20">
            <h2 className="font-headline font-bold text-base text-on-surface">
              Professional Affiliations
            </h2>
            {application.affiliations.length === 0 ? (
              <p className="text-sm text-on-surface-variant mt-2">No affiliations recorded.</p>
            ) : (
              <ul className="mt-3 space-y-2">
                {application.affiliations.map((entry, index) => (
                  <li key={`affiliation-${index}`} className="text-sm text-on-surface">
                    <span className="font-semibold">{entry.role}</span>
                    {" · "}
                    {entry.organization}
                    {" · since "}
                    {entry.since}
                    {entry.evidenceUrl ? (
                      <>
                        {" · "}
                        <a
                          className="text-primary hover:underline"
                          href={entry.evidenceUrl}
                          rel="noreferrer"
                          target="_blank"
                        >
                          Evidence
                        </a>
                      </>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="p-5 rounded-2xl bg-surface-container border border-outline-variant/20">
            <h2 className="font-headline font-bold text-base text-on-surface">Research Portfolio</h2>
            <p className="text-sm text-on-surface mt-2">
              {application.portfolio || "No portfolio provided."}
            </p>
          </section>

          <section className="p-5 rounded-2xl bg-surface-container border border-outline-variant/20">
            <h2 className="font-headline font-bold text-base text-on-surface">Specialization</h2>
            <p className="text-sm text-on-surface mt-2">
              Specializations: {application.specializations.join(", ") || "None"}
            </p>
            <p className="text-sm text-on-surface mt-1">
              Languages: {application.languages.join(", ") || "None"}
            </p>
          </section>

          {application.reviewNote ? (
            <section className="p-5 rounded-2xl bg-surface-container border border-outline-variant/20">
              <h2 className="font-headline font-bold text-base text-on-surface">
                Previous review note
              </h2>
              <p className="text-sm text-on-surface mt-2">{application.reviewNote}</p>
            </section>
          ) : null}
        </div>

        <aside className="lg:sticky lg:top-6 self-start">
          <VerificationDecisionForm
            applicationId={application.id}
            reviewable={reviewable}
            updatedAt={application.updatedAt}
          />
        </aside>
      </div>
    </>
  );
}
