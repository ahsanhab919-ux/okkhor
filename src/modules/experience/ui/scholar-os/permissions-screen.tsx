"use client";

import Link from "next/link";

import type { ScholarOsPermissionsLabels } from "./types";

const CAPABILITY_ROWS: readonly {
  capability: string;
  learner: boolean;
  scholar: boolean;
  admin: boolean;
}[] = [
  { capability: "Master Archive, Search & Library Saves", learner: true, scholar: true, admin: true },
  { capability: "Community Threads, Replies & Votes", learner: true, scholar: true, admin: true },
  { capability: "Journal Club Sessions & RSVPs", learner: true, scholar: true, admin: true },
  { capability: "Scholar OS & Research Authoring Studio", learner: false, scholar: true, admin: true },
  { capability: "Editorial Review & Publish Approval", learner: false, scholar: false, admin: true },
  { capability: "Cloudflare R2 Bulk Media Ingestion", learner: false, scholar: false, admin: true },
  { capability: "Community Moderation & Scholar Verification", learner: false, scholar: false, admin: true },
  { capability: "Revenue Ledger, Broadcasts & Operational Calendar", learner: false, scholar: false, admin: true },
];

function fillTemplate(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    key in values ? String(values[key]) : match,
  );
}

/**
 * Identity & RBAC governance view inside Scholar OS, backed by real roles, active session count,
 * and scholar verification status resolved server-side.
 */
export function ScholarOsPermissionsScreen({
  labels,
  roles,
  activeSessionCount,
  verificationStatus,
}: {
  labels: ScholarOsPermissionsLabels;
  roles: readonly string[];
  activeSessionCount: number;
  verificationStatus?: string;
}) {
  const isAdmin = roles.includes("admin");

  return (
    <>
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-widest text-primary">
            {labels.eyebrow}
          </span>
          <h1 className="font-headline text-2xl sm:text-3xl font-extrabold tracking-tight text-on-surface mt-0.5">
            {labels.title}
          </h1>
          <p className="text-sm text-on-surface-variant mt-1">{labels.lead}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href="/settings/security"
            className="px-3.5 py-2.5 rounded-xl bg-surface-container-high border border-outline-variant/25 text-xs font-bold text-on-surface hover:border-primary transition-colors flex items-center gap-1.5"
          >
            <span className="material-symbols-outlined text-base">shield</span>
            <span>{labels.manageSecurity}</span>
          </Link>
          {isAdmin && (
            <Link
              href="/admin-console"
              className="px-4 py-2.5 rounded-xl bg-gradient-to-br from-primary-container to-primary text-on-primary-container text-xs font-bold shadow-md shadow-primary/15 hover:opacity-95 transition-all flex items-center gap-1.5"
            >
              <span className="material-symbols-outlined text-base">admin_panel_settings</span>
              <span>{labels.openAdmin}</span>
            </Link>
          )}
        </div>
      </div>

      {/* 3 Status Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5 mb-6">
        <section className="p-5 rounded-2xl bg-surface-container border border-outline-variant/20">
          <div className="text-xs font-bold uppercase tracking-wider text-on-surface-variant mb-3">
            {labels.rolesTitle}
          </div>
          <div className="flex flex-wrap gap-2">
            {roles.map((role) => (
              <span
                key={role}
                className="px-3 py-1 rounded-full bg-primary/15 text-primary text-xs font-bold uppercase tracking-wider"
              >
                {role}
              </span>
            ))}
          </div>
        </section>

        <section className="p-5 rounded-2xl bg-surface-container border border-outline-variant/20">
          <div className="text-xs font-bold uppercase tracking-wider text-on-surface-variant mb-2">
            {labels.sessionsTitle}
          </div>
          <div className="font-headline text-2xl font-extrabold text-on-surface">
            {activeSessionCount}
          </div>
          <p className="text-xs text-on-surface-variant mt-1">
            {fillTemplate(labels.sessionsCountTemplate, { count: activeSessionCount })}
          </p>
        </section>

        <section className="p-5 rounded-2xl bg-surface-container border border-outline-variant/20 flex flex-col justify-between">
          <div>
            <div className="text-xs font-bold uppercase tracking-wider text-on-surface-variant mb-2">
              {labels.verificationTitle}
            </div>
            <div className="font-headline text-lg font-extrabold text-on-surface capitalize">
              {verificationStatus ? verificationStatus.replace(/_/g, " ") : labels.verificationNone}
            </div>
          </div>
          <Link
            href="/scholar-verify"
            className="text-xs font-bold text-primary hover:underline mt-3 inline-flex items-center gap-1"
          >
            <span>{labels.openVerification}</span>
            <span className="material-symbols-outlined text-sm">arrow_forward</span>
          </Link>
        </section>
      </div>

      {/* RBAC Matrix */}
      <section className="rounded-2xl bg-surface-container border border-outline-variant/20 overflow-hidden">
        <div className="p-5 border-b border-outline-variant/15">
          <h2 className="font-headline font-bold text-base text-on-surface">
            {labels.matrixTitle}
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-outline-variant/15 text-[11px] uppercase tracking-wider text-on-surface-variant bg-surface-container-low/50">
                <th className="py-3 px-5 font-bold">{labels.colCapability}</th>
                <th className="py-3 px-4 font-bold text-center">{labels.colLearner}</th>
                <th className="py-3 px-4 font-bold text-center">{labels.colScholar}</th>
                <th className="py-3 px-4 font-bold text-center">{labels.colAdmin}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant/10">
              {CAPABILITY_ROWS.map((row) => (
                <tr key={row.capability}>
                  <td className="py-3 px-5 font-medium text-on-surface">{row.capability}</td>
                  {[row.learner, row.scholar, row.admin].map((allowed, idx) => (
                    <td key={idx} className="py-3 px-4 text-center">
                      <span
                        className={`material-symbols-outlined text-lg ${
                          allowed ? "text-emerald-700 dark:text-emerald-400" : "text-outline-variant"
                        }`}
                      >
                        {allowed ? "check_circle" : "remove"}
                      </span>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
