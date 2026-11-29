import type { PreparationActionKind } from "@/src/modules/operational-calendar/domain/calendar-types";

/**
 * The readiness checklist, grouped exactly as `operational-calendar.md` §5 records it. It is fixed
 * here — not duplicated into the runbook — so the model and the operating procedure cannot drift
 * (§5). The wording mirrors the markdown checklist verbatim, one string per item.
 */
export type ReadinessChecklist = {
  /** §5.1 — pre-window planning (T-72h, impact-dependent). */
  preWindow: string[];
  /** §5.2 — the 24-hour readiness checks (T-24h, per the 24-Hour Readiness Rule). */
  twentyFourHour: string[];
  /** §5.3 — posture to hold during the window. */
  duringWindow: string[];
  /** §5.4 — exit criteria that close the window. */
  exitCriteria: string[];
};

/** §5.1–§5.4 as frozen grouped data, worded as the model of record records it. */
export const READINESS_CHECKLIST: ReadinessChecklist = {
  preWindow: [
    "Confirm the calendar event is current and still expected (correct any stale entry).",
    "Name the readiness owner and the on-call for the window.",
    "Confirm expected impact and the critical paths the peak stresses.",
    "Announce the upcoming window to the team (operational communication).",
  ],
  twentyFourHour: [
    "Warm caches and critical manifests.",
    "Validate queue depth against its target.",
    "Validate cache hit targets (hash route/probe to confirm hits, not misses).",
    "Reduce or pause risky background jobs for the window.",
    "Confirm observability covers cache hit targets, queue depth, and critical-path health.",
    "Confirm rollback/abort path for every automated preparation action (§7).",
  ],
  duringWindow: [
    "Preserve auth, playback, progress, and subscription-critical paths first.",
    "Shed non-essential writes before shedding critical ones.",
    "If recommendations degrade, fall back to trending/editorial content.",
    "Prefer degraded continuity over hard failure.",
  ],
  exitCriteria: [
    "Traffic has returned to the pre-window baseline.",
    "Risky background jobs have been restored.",
    "Every automated action taken is recorded (what, when, why, reversible?).",
    "Any user-visible degradation was backed by a **recorded human decision**.",
  ],
};

/**
 * A preparation action's definition (`operational-calendar.md` §6). `reversible` is a literal `true`
 * because `ADR-008` permits automation to touch only reversible actions; `rollback` states how the
 * action is undone, so an incorrect prediction leaves no lasting effect (§6, runbook §9).
 */
export type PreparationActionDefinition = {
  kind: PreparationActionKind;
  label: string;
  description: string;
  reversible: true;
  rollback: string;
};

/**
 * The three §6 actions, keyed by kind. The platform only **records** one of these once a human
 * confirms it; it never performs the warming or the job reduction itself (§6).
 */
export const PREPARATION_ACTIONS: Record<PreparationActionKind, PreparationActionDefinition> = {
  warm_cache: {
    kind: "warm_cache",
    label: "Warm caches",
    description: "Pre-populate the caches the peak will hit, ahead of the window.",
    reversible: true,
    rollback: "Warmed entries are read-only and expire on their normal TTL; no state was changed.",
  },
  warm_manifest: {
    kind: "warm_manifest",
    label: "Warm critical manifests",
    description: "Warm the critical manifests so they are served hot when the peak arrives.",
    reversible: true,
    rollback: "Drop the warmed manifest and let it rebuild on demand; it is derived, not source data.",
  },
  reduce_background_jobs: {
    kind: "reduce_background_jobs",
    label: "Reduce risky background jobs",
    description: "Reduce or pause risky background jobs for the duration of the window.",
    reversible: true,
    rollback: "Restore the reduced or paused background jobs to their prior schedule.",
  },
};
