"use client";

import Link from "next/link";
import { useState } from "react";

import { useScholarOsChrome } from "../scholar-os/scholar-os-chrome";

export type AdminVerificationRow = {
  id: string;
  userId: string;
  fullName: string;
  affiliation: string;
  specialization: string;
  status: string;
  updatedAt: string;
};

export function AdminScholarsConsoleScreen({
  initialApplications,
}: {
  initialApplications: AdminVerificationRow[];
}) {
  const { showToast } = useScholarOsChrome();
  const [applications, setApplications] = useState(initialApplications);
  const [busyId, setBusyId] = useState<string | null>(null);

  async function decide(app: AdminVerificationRow, status: "approved" | "rejected") {
    setBusyId(app.id);
    try {
      const response = await fetch(`/api/verification/applications/${encodeURIComponent(app.id)}`, {
        method: "PATCH",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          status,
          updatedAt: app.updatedAt,
          reviewNote:
            status === "approved"
              ? "Approved via Admin Console."
              : "Please provide additional verifiable institutional credentials.",
        }),
      });

      if (!response.ok) {
        showToast("Could not record verification decision.", "warning");
        return;
      }

      const payload = (await response.json()) as { application?: { status: string; updatedAt: string } };
      setApplications((prev) =>
        prev.map((row) =>
          row.id === app.id
            ? {
                ...row,
                status: payload.application?.status ?? status,
                updatedAt: payload.application?.updatedAt ?? new Date().toISOString(),
              }
            : row,
        ),
      );
      showToast(`Application for ${app.fullName} marked ${status}.`, "success");
    } catch {
      showToast("Network error while reviewing application.", "warning");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <>
      <div className="mb-6">
        <span className="text-[11px] font-bold uppercase tracking-widest text-primary">
          Credentials Verification
        </span>
        <h1 className="font-headline text-2xl sm:text-3xl font-extrabold tracking-tight text-on-surface mt-0.5">
          Scholar Verification Queue
        </h1>
        <p className="text-sm text-on-surface-variant mt-1">
          Review scholar credentials and grant verified author privileges across the platform.
        </p>
      </div>

      {applications.length === 0 ? (
        <section className="p-10 rounded-2xl bg-surface-container border border-outline-variant/20 text-center text-sm text-on-surface-variant">
          No scholar verification applications submitted yet.
        </section>
      ) : (
        <div className="space-y-3">
          {applications.map((app) => {
            const reviewable = app.status === "submitted" || app.status === "under_review";
            return (
              <article
                key={app.id}
                className="p-5 rounded-2xl bg-surface-container border border-outline-variant/20 flex flex-col md:flex-row md:items-center justify-between gap-4"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-headline font-bold text-base text-on-surface">
                      {app.fullName}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full bg-primary/15 text-primary text-[11px] font-bold uppercase">
                      {app.status}
                    </span>
                  </div>
                  <p className="text-xs text-on-surface-variant mt-1">
                    {app.affiliation} · {app.specialization}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <Link
                    href={`/admin-console/scholars/${app.id}`}
                    className="px-3 py-1.5 rounded-xl bg-surface-container-high text-xs font-bold text-on-surface"
                  >
                    Inspect Dossier
                  </Link>
                  {reviewable && (
                    <>
                      <button
                        type="button"
                        disabled={busyId === app.id}
                        onClick={() => void decide(app, "approved")}
                        className="px-3 py-1.5 rounded-xl bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 text-xs font-bold hover:bg-emerald-500/25 disabled:opacity-50"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        disabled={busyId === app.id}
                        onClick={() => void decide(app, "rejected")}
                        className="px-3 py-1.5 rounded-xl bg-error/15 text-error text-xs font-bold hover:bg-error/25 disabled:opacity-50"
                      >
                        Reject
                      </button>
                    </>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </>
  );
}
