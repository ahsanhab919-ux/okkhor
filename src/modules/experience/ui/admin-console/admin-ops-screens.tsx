"use client";

import Link from "next/link";

import { HeroFrame } from "../consumer/primitives";
import type { ScholarOsMediaBatchRow } from "../scholar-os/types";
import type { WatchDiscoveryCatalog } from "@/src/modules/discovery/domain/discovery-types";
import type { EdgeConfigSnapshot } from "@/src/modules/platform/infrastructure/cloudflare-edge-config";
import { CalendarEventCreator } from "./calendar-event-creator";
import { EdgeControlPanel } from "./edge-control-panel";
import {
  WatchDiscoveryAdminPanel,
  type AdminEpisodeOption,
} from "./watch-discovery-admin-panel";
import {
  WatchSpotlightControl,
  type SpotlightDisciplineOption,
} from "./watch-spotlight-control";

export function AdminUploadConsoleScreen({ batches }: { batches: ScholarOsMediaBatchRow[] }) {
  return (
    <>
      <HeroFrame
        className="mb-6"
        eyebrow="Cloudflare R2 Ingestion (ADR-003)"
        title="Bulk Media Upload"
        lead="Monitor presigned direct-to-R2 ingestion batches with server-verified size and MIME controls."
      />

      {batches.length === 0 ? (
        <section className="p-10 rounded-2xl bg-surface-container border border-outline-variant/20 text-center text-sm text-on-surface-variant">
          No R2 media ingestion batches created yet.
        </section>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {batches.map((batch) => (
            <Link
              key={batch.id}
              href={`/admin-console/upload/${batch.id}`}
              className="p-5 rounded-2xl bg-surface-container border border-outline-variant/20 hover:border-primary/40 transition-colors"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-headline font-bold text-base text-on-surface">
                  {batch.label}
                </span>
                <span className="px-2.5 py-0.5 rounded-full bg-primary/15 text-primary text-[10px] font-bold uppercase">
                  {batch.status}
                </span>
              </div>
              <p className="text-xs text-on-surface-variant mt-2">
                {batch.uploadedCount}/{batch.assetCount} assets uploaded · Updated{" "}
                {batch.updatedAt.slice(0, 10)}
              </p>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}

export function AdminAnalyticsConsoleScreen({
  contentByStatus,
  topTags,
  communityCategories,
  verificationByStatus,
  activationFunnel,
  eventCounts,
  sessionCount,
  qoe,
}: {
  contentByStatus: { label: string; count: number }[];
  topTags: { tag: string; count: number }[];
  communityCategories: { category: string; count: number }[];
  verificationByStatus: { label: string; count: number }[];
  activationFunnel: { step: string; count: number }[];
  eventCounts: { label: string; count: number }[];
  sessionCount: number;
  qoe: {
    lane: string;
    sessions: number;
    deliveredMinutes: number;
    deliveredBytes: number;
    startupP50Ms: number;
    startupP95Ms: number;
    failuresPerSession: number;
    completionRate: number;
    mismatches: number;
    deliveredHourUsd: number;
  }[];
}) {
  return (
    <>
      <HeroFrame
        className="mb-6"
        eyebrow="Cross-Domain Telemetry"
        title="Platform Analytics"
        lead="Live distributions across editorial content statuses, top research disciplines, community categories, and scholar verification pipeline."
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="p-5 rounded-2xl bg-surface-container border border-outline-variant/20">
          <h2 className="font-headline font-bold text-base text-on-surface mb-4">
            Editorial Pipeline
          </h2>
          <div className="space-y-2.5">
            {contentByStatus.map((row) => (
              <div
                key={row.label}
                className="flex items-center justify-between p-3 rounded-xl bg-surface-container-low text-xs font-semibold"
              >
                <span className="capitalize">{row.label.replace(/_/g, " ")}</span>
                <span className="font-extrabold text-primary">{row.count}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="p-5 rounded-2xl bg-surface-container border border-outline-variant/20">
          <h2 className="font-headline font-bold text-base text-on-surface mb-4">
            Scholar Verification Pipeline
          </h2>
          <div className="space-y-2.5">
            {verificationByStatus.map((row) => (
              <div
                key={row.label}
                className="flex items-center justify-between p-3 rounded-xl bg-surface-container-low text-xs font-semibold"
              >
                <span className="capitalize">{row.label.replace(/_/g, " ")}</span>
                <span className="font-extrabold text-tertiary">{row.count}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="p-5 rounded-2xl bg-surface-container border border-outline-variant/20">
          <h2 className="font-headline font-bold text-base text-on-surface mb-4">
            Top Research Disciplines
          </h2>
          {topTags.length === 0 ? (
            <p className="text-xs text-on-surface-variant">No research tags indexed yet.</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {topTags.map((row) => (
                <span
                  key={row.tag}
                  className="px-3 py-1.5 rounded-xl bg-surface-container-low text-xs font-bold text-on-surface"
                >
                  #{row.tag} · <span className="text-primary">{row.count}</span>
                </span>
              ))}
            </div>
          )}
        </section>

        <section className="p-5 rounded-2xl bg-surface-container border border-outline-variant/20">
          <h2 className="font-headline font-bold text-base text-on-surface mb-4">
            Community Categories
          </h2>
          {communityCategories.length === 0 ? (
            <p className="text-xs text-on-surface-variant">No community threads yet.</p>
          ) : (
            <div className="space-y-2">
              {communityCategories.map((row) => (
                <div
                  key={row.category}
                  className="flex items-center justify-between p-3 rounded-xl bg-surface-container-low text-xs font-semibold"
                >
                  <span>{row.category}</span>
                  <span className="font-extrabold text-emerald-700 dark:text-emerald-400">{row.count}</span>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="p-5 rounded-2xl bg-surface-container border border-outline-variant/20">
          <h2 className="font-headline font-bold text-base text-on-surface mb-4">
            Activation Funnel · {sessionCount} sessions
          </h2>
          <div className="space-y-2.5">
            {activationFunnel.map((row) => (
              <div
                key={row.step}
                className="flex items-center justify-between p-3 rounded-xl bg-surface-container-low text-xs font-semibold"
              >
                <span className="capitalize">{row.step.replace(/_/g, " ")}</span>
                <span className="font-extrabold text-primary">{row.count}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="p-5 rounded-2xl bg-surface-container border border-outline-variant/20">
          <h2 className="font-headline font-bold text-base text-on-surface mb-4">Live Events</h2>
          {eventCounts.length === 0 ? (
            <p className="text-xs text-on-surface-variant">No events recorded in the last 30 days.</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {eventCounts.map((row) => (
                <span
                  key={row.label}
                  className="px-3 py-1.5 rounded-xl bg-surface-container-low text-xs font-bold text-on-surface"
                >
                  {row.label.replace(/_/g, " ")} · <span className="text-primary">{row.count}</span>
                </span>
              ))}
            </div>
          )}
        </section>

        <section className="p-5 rounded-2xl bg-surface-container border border-outline-variant/20 lg:col-span-2">
          <h2 className="font-headline font-bold text-base text-on-surface mb-4">
            Playback QoE · Delivered Minutes
          </h2>
          {!qoe.some((row) => row.sessions > 0) ? (
            <p className="text-xs text-on-surface-variant">
              No QoE telemetry in the last 30 days.
            </p>
          ) : (
            <div className="space-y-2.5">
              {qoe.map((row) => (
                <div
                  key={row.lane}
                  className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 p-3 rounded-xl bg-surface-container-low text-xs font-semibold"
                >
                  <span className="uppercase font-extrabold text-primary">{row.lane}</span>
                  <span>{row.deliveredMinutes.toFixed(1)} min delivered</span>
                  <span>startup p95 {Math.round(row.startupP95Ms)} ms</span>
                  <span>{(row.completionRate * 100).toFixed(0)}% completed</span>
                  <span>{row.failuresPerSession.toFixed(2)} fails/session</span>
                  <span className="text-tertiary">${row.deliveredHourUsd.toFixed(4)}/delivered-hr</span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </>
  );
}

export function AdminSettingsConsoleScreen({
  runtimeName,
  architecture,
  defaultLocale,
  accessTokenMinutes,
  refreshTokenDays,
  readinessEvents,
  spotlightDiscipline = null,
  spotlightOptions = [],
  discoveryCatalog,
  discoveryEpisodes = [],
  edgeConfig,
  canToggleMaintenance = false,
  canCreateCalendarEvents = false,
}: {
  runtimeName: string;
  architecture: string;
  defaultLocale: string;
  accessTokenMinutes: number;
  refreshTokenDays: number;
  readinessEvents: {
    id: string;
    title: string;
    region: string;
    impact: string;
    windowStart: string;
  }[];
  spotlightDiscipline?: string | null;
  spotlightOptions?: SpotlightDisciplineOption[];
  discoveryCatalog?: WatchDiscoveryCatalog;
  discoveryEpisodes?: AdminEpisodeOption[];
  edgeConfig?: EdgeConfigSnapshot;
  canToggleMaintenance?: boolean;
  canCreateCalendarEvents?: boolean;
}) {
  return (
    <>
      <HeroFrame
        className="mb-6"
        eyebrow="Runtime & Predictive Operations (ADR-008)"
        title="System Settings & Operational Readiness"
        lead="Inspect live platform configuration, session lifetimes, and regional demand calendar readiness."
      />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
        <div className="p-5 rounded-2xl bg-surface-container border border-outline-variant/20">
          <div className="text-xs font-bold uppercase text-on-surface-variant">Platform Runtime</div>
          <div className="font-headline text-lg font-extrabold text-on-surface mt-1">
            {runtimeName} · {architecture}
          </div>
          <div className="text-xs text-on-surface-variant mt-1">Default locale: {defaultLocale}</div>
        </div>
        <div className="p-5 rounded-2xl bg-surface-container border border-outline-variant/20">
          <div className="text-xs font-bold uppercase text-on-surface-variant">Session Policy</div>
          <div className="font-headline text-lg font-extrabold text-on-surface mt-1">
            {accessTokenMinutes}m access / {refreshTokenDays}d refresh
          </div>
          <div className="text-xs text-emerald-700 dark:text-emerald-400 mt-1">DB session revocation enforced</div>
        </div>
        <div className="p-5 rounded-2xl bg-surface-container border border-outline-variant/20">
          <div className="text-xs font-bold uppercase text-on-surface-variant">
            Operational Calendar
          </div>
          <div className="font-headline text-lg font-extrabold text-on-surface mt-1">
            {readinessEvents.length} active readiness window(s)
          </div>
        </div>
      </div>

      {edgeConfig && (
        <EdgeControlPanel
          initialConfig={edgeConfig}
          canToggleMaintenance={canToggleMaintenance}
        />
      )}

      <WatchSpotlightControl
        initialSpotlight={spotlightDiscipline}
        options={spotlightOptions}
      />

      {discoveryCatalog && (
        <WatchDiscoveryAdminPanel
          initialCatalog={discoveryCatalog}
          episodes={discoveryEpisodes}
        />
      )}

      <section className="p-5 rounded-2xl bg-surface-container border border-outline-variant/20">
        <h2 className="font-headline font-bold text-base text-on-surface mb-4">
          Upcoming Regional Readiness Windows
        </h2>
        {readinessEvents.length === 0 ? (
          <p className="text-xs text-on-surface-variant">
            No upcoming operational calendar windows scheduled.
          </p>
        ) : (
          <div className="space-y-2.5">
            {readinessEvents.map((event) => (
              <div
                key={event.id}
                className="p-3.5 rounded-xl bg-surface-container-low border border-outline-variant/15 flex items-center justify-between gap-3"
              >
                <div>
                  <div className="text-xs font-bold text-on-surface">{event.title}</div>
                  <div className="text-[11px] text-on-surface-variant">
                    {event.region} · Starts {event.windowStart.slice(0, 10)}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-0.5 rounded-full bg-tertiary/15 text-tertiary text-[10px] font-bold uppercase">
                    {event.impact}
                  </span>
                  {canCreateCalendarEvents && (
                    <button
                      type="button"
                      onClick={async () => {
                        if (!window.confirm(`Delete readiness window "${event.title}"?`)) return;
                        const res = await fetch(
                          `/api/operational-calendar/events?id=${encodeURIComponent(event.id)}`,
                          { method: "DELETE", credentials: "include" },
                        );
                        if (res.ok) window.location.reload();
                      }}
                      className="text-[11px] font-bold text-error hover:underline"
                    >
                      Delete
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
        {canCreateCalendarEvents && <CalendarEventCreator />}
      </section>
    </>
  );
}

export function AdminPermissionsConsoleScreen({
  counts,
}: {
  counts: { learners: number; scholars: number; admins: number };
}) {
  return (
    <>
      <HeroFrame
        className="mb-6"
        eyebrow="Access Control & Governance"
        title="Permissions & RBAC Policy"
        lead="Role distribution across the member directory and service-enforced capability matrix."
        actions={
          <Link
            href="/admin-console/users"
            className="px-4 py-2.5 rounded-xl bg-primary text-on-primary-container text-xs font-bold"
          >
            Manage Member Roles
          </Link>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
        <div className="p-5 rounded-2xl bg-surface-container border border-outline-variant/20">
          <div className="text-xs font-bold uppercase text-on-surface-variant">Learners</div>
          <div className="font-headline text-3xl font-extrabold text-on-surface mt-1">
            {counts.learners}
          </div>
        </div>
        <div className="p-5 rounded-2xl bg-surface-container border border-primary/25">
          <div className="text-xs font-bold uppercase text-on-surface-variant">Verified Scholars</div>
          <div className="font-headline text-3xl font-extrabold text-primary mt-1">
            {counts.scholars}
          </div>
        </div>
        <div className="p-5 rounded-2xl bg-surface-container border border-tertiary/25">
          <div className="text-xs font-bold uppercase text-on-surface-variant">Administrators</div>
          <div className="font-headline text-3xl font-extrabold text-tertiary mt-1">
            {counts.admins}
          </div>
        </div>
      </div>

      <section className="p-5 rounded-2xl bg-surface-container border border-outline-variant/20 space-y-2 text-xs text-on-surface-variant">
        <h2 className="font-headline font-bold text-base text-on-surface mb-2">
          Enforced Security Controls
        </h2>
        <p>• Public registration always assigns the learner role only; admin self-assignment is blocked.</p>
        <p>• Every API route re-resolves user roles and session revocation state directly from the database.</p>
        <p>• Content edits verify author ownership or administrator role before invoking Gemini summarization.</p>
        <p>• Media uploads enforce MIME blocklists, dot-segment sanitization, and post-upload HEAD size checks.</p>
      </section>
    </>
  );
}
