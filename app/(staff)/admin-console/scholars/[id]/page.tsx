import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import React, { cache } from "react";

import { HeroFrame, SecondaryAction } from "@/src/modules/experience/ui/consumer/primitives";
import { hasScope } from "@/src/modules/identity/domain/staff-authorization";
import { getApplicationForReview } from "@/src/modules/verification/application/verification-service";
import { VerificationError } from "@/src/modules/verification/domain/verification-errors";
import { VerificationDecisionForm } from "@/src/modules/verification/ui/verification-review";

import { getStaffViewer } from "../../../../settings-session";

export const dynamic = "force-dynamic";

type AdminConsoleScholarDetailPageProps = {
  params: Promise<{ id: string }>;
};

const loadViewer = cache(getStaffViewer);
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
    redirect("/auth/admin?next=%2Fadmin-console");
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
      <HeroFrame
        className="mb-6"
        eyebrow={application.status}
        title={application.displayName}
        lead="Review the scholar credentials, then approve to grant author privileges or reject with a note."
        actions={<SecondaryAction href="/admin-console/scholars">Back to the queue</SecondaryAction>}
      />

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
