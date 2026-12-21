"use client";

import { useState } from "react";

import type { EdgeConfigSnapshot } from "@/src/modules/platform/infrastructure/cloudflare-edge-config";

export function EdgeControlPanel({
  initialConfig,
  canToggleMaintenance,
}: {
  initialConfig: EdgeConfigSnapshot;
  canToggleMaintenance: boolean;
}) {
  const [config, setConfig] = useState<EdgeConfigSnapshot>(initialConfig);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  async function save(patch: {
    maintenanceMode?: boolean;
    featureFlags?: Partial<EdgeConfigSnapshot["featureFlags"]>;
  }) {
    setBusy(true);
    setStatus(null);
    try {
      const res = await fetch("/api/admin/edge-config", {
        method: "PUT",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(patch),
      });
      const json = (await res.json().catch(() => ({}))) as {
        config?: EdgeConfigSnapshot;
        error?: { message?: string };
      };
      if (!res.ok || !json.config) {
        setStatus(json.error?.message ?? "Could not update Cloudflare Edge KV.");
        return;
      }
      setConfig(json.config);
      setStatus("Saved to Cloudflare Workers KV (propagates globally within ~60s).");
    } catch {
      setStatus("Network error while updating edge configuration.");
    } finally {
      setBusy(false);
    }
  }

  async function purgeCache() {
    setBusy(true);
    setStatus(null);
    try {
      const res = await fetch("/api/admin/edge-config", {
        method: "POST",
        credentials: "include",
      });
      const json = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
      if (!res.ok) {
        setStatus(json.error?.message ?? "Could not purge Cloudflare edge cache.");
        return;
      }
      setStatus("Cloudflare edge cache purged across all global PoPs.");
    } catch {
      setStatus("Network error while purging edge cache.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="p-5 rounded-2xl bg-surface-container border border-outline-variant/20 mb-6">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h2 className="font-headline font-bold text-base text-on-surface">
            Cloudflare Edge Control Plane (Workers KV)
          </h2>
          <p className="text-xs text-on-surface-variant mt-0.5">
            Live global feature flags and emergency maintenance kill-switch served from{" "}
            <code className="font-mono">OKKHOR_EDGE_CONFIG</code>.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={busy || !config.configured}
            onClick={() => void purgeCache()}
            className="px-3 py-1 rounded-lg bg-surface-container-high border border-outline-variant/30 text-xs font-bold text-on-surface hover:bg-surface-container-highest disabled:opacity-50"
          >
            Purge Edge Cache
          </button>
          <span
            className={`px-2.5 py-1 rounded-full text-[11px] font-bold ${
              config.configured
                ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                : "bg-amber-500/15 text-amber-700 dark:text-amber-300"
            }`}
          >
            {config.configured ? "KV Connected" : "KV Not Configured"}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="p-4 rounded-xl bg-surface-container-low border border-outline-variant/20 flex items-center justify-between gap-3">
          <div>
            <div className="text-xs font-bold text-on-surface">Emergency Maintenance Mode</div>
            <div className="text-[11px] text-on-surface-variant mt-0.5">
              Returns HTTP 503 maintenance screen at Cloudflare edge for public traffic. Owner-only.
            </div>
          </div>
          <button
            type="button"
            disabled={busy || !config.configured || !canToggleMaintenance}
            onClick={() => {
              const next = !config.maintenanceMode;
              if (
                next &&
                !window.confirm(
                  "Enable global Maintenance Mode? Public visitors will receive a 503 maintenance page.",
                )
              ) {
                return;
              }
              void save({ maintenanceMode: next });
            }}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors disabled:opacity-50 ${
              config.maintenanceMode
                ? "bg-error text-on-error"
                : "bg-surface-container-high text-on-surface border border-outline-variant/30"
            }`}
          >
            {config.maintenanceMode ? "ACTIVE (503)" : "Off"}
          </button>
        </div>

        <div className="p-4 rounded-xl bg-surface-container-low border border-outline-variant/20 space-y-2.5">
          <div className="text-xs font-bold text-on-surface">Global Feature Flags</div>
          {(
            [
              ["mobileSwipePreviewEnabled", "Mobile Swipe & Hover Previews"],
              ["cfImageTransformationsEnabled", "Cloudflare Image Transformations"],
              ["scholarOsEnabled", "Phase 2 Scholar OS Surface"],
            ] as const
          ).map(([key, label]) => (
            <label
              key={key}
              className="flex items-center justify-between gap-3 text-xs text-on-surface cursor-pointer"
            >
              <span>{label}</span>
              <input
                type="checkbox"
                checked={config.featureFlags[key]}
                disabled={busy || !config.configured}
                onChange={(e) =>
                  void save({ featureFlags: { [key]: e.target.checked } })
                }
                className="h-4 w-4 accent-primary"
              />
            </label>
          ))}
        </div>
      </div>

      {status && (
        <p className="text-xs font-medium text-primary mt-3" role="status">
          {status}
        </p>
      )}
    </section>
  );
}
