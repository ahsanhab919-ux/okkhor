"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";

import type { DeviceSummary } from "@/src/modules/identity/application/device-service";
import type { DeviceType } from "@/src/modules/identity/domain/device-classification";

import type {
  AccountDeviceLabels,
  AccountHistoryLabels,
  HistoryRowView,
} from "./account-labels";

/** The display order of the device groups (§4.6). */
const TYPE_ORDER: DeviceType[] = ["phone", "tablet", "computer", "tv", "other"];

function formatDay(iso: string): string {
  return iso.slice(0, 10);
}

/**
 * The `/account/devices` island (`§4.6`): the member's devices grouped by type, each with its name,
 * first/last seen and masked IP, the one in use marked "This device" — with inline rename, per-device
 * sign-out, a sign-out-all action, and the login-history list. Copy arrives pre-resolved (`ADR-002`);
 * the island holds only busy/status/edit state and calls the WP2d routes.
 */
export function AccountDevicesScreen({
  devices,
  history,
  labels,
  historyLabels,
}: {
  devices: DeviceSummary[];
  history: HistoryRowView[];
  labels: AccountDeviceLabels;
  historyLabels: AccountHistoryLabels;
}) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [busyAll, setBusyAll] = useState(false);
  const [confirmingSignOut, setConfirmingSignOut] = useState(false);
  const confirmationId = useId();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState("");
  const [status, setStatus] = useState<{ tone: "success" | "error"; message: string } | null>(null);

  const grouped = TYPE_ORDER.map((type) => ({
    type,
    items: devices.filter((device) => (device.deviceType ?? "other") === type),
  })).filter((group) => group.items.length > 0);

  async function signOutDevice(deviceId: string) {
    setBusyId(deviceId);

    try {
      const response = await fetch(`/api/account/devices/${deviceId}`, {
        method: "DELETE",
        credentials: "include",
      });

      if (!response.ok) {
        throw new Error(labels.signOutFailed);
      }

      setStatus({ tone: "success", message: labels.signedOut });
      router.refresh();
    } catch (error) {
      setStatus({ tone: "error", message: error instanceof Error ? error.message : labels.signOutFailed });
    } finally {
      setBusyId(null);
    }
  }

  async function signOutAll() {
    setBusyAll(true);
    setStatus(null);

    try {
      const response = await fetch("/api/auth/sessions/revoke-all", {
        method: "POST",
        credentials: "include",
      });

      if (!response.ok) {
        throw new Error(labels.signOutFailed);
      }

      setStatus({ tone: "success", message: labels.allSignedOut });
      setConfirmingSignOut(false);
      router.refresh();
    } catch (error) {
      setStatus({ tone: "error", message: error instanceof Error ? error.message : labels.signOutFailed });
    } finally {
      setBusyAll(false);
    }
  }

  async function saveName(deviceId: string) {
    setBusyId(deviceId);

    try {
      const response = await fetch(`/api/account/devices/${deviceId}`, {
        method: "PATCH",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: draftName }),
      });

      if (!response.ok) {
        throw new Error(labels.renameFailed);
      }

      setEditingId(null);
      setStatus({ tone: "success", message: labels.renamed });
      router.refresh();
    } catch (error) {
      setStatus({ tone: "error", message: error instanceof Error ? error.message : labels.renameFailed });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      {status && (
        <p
          role={status.tone === "error" ? "alert" : "status"}
          className={`text-sm ${status.tone === "success" ? "text-primary" : "text-tertiary"}`}
        >
          {status.message}
        </p>
      )}

      <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-5">
        <div className="flex items-start justify-between gap-4 mb-3">
          <div>
            <h2 className="font-headline text-sm font-bold text-on-surface">{labels.title}</h2>
            <p className="text-xs text-on-surface-variant mt-1">{labels.lead}</p>
          </div>
          <button
            type="button"
            onClick={() => setConfirmingSignOut((current) => !current)}
            disabled={busyAll}
            aria-expanded={confirmingSignOut}
            aria-controls={confirmationId}
            className="shrink-0 rounded-xl border border-tertiary/40 px-3 py-1.5 text-xs font-bold text-tertiary hover:bg-tertiary/10 disabled:opacity-60"
          >
            {labels.signOutAll}
          </button>
        </div>

        <div id={confirmationId} hidden={!confirmingSignOut} className="mb-4 rounded-xl border border-tertiary/35 p-3">
          <p className="text-sm text-on-surface-variant">{labels.signOutAllHint}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              className="rounded-lg border border-tertiary/50 px-3 py-1.5 text-xs font-bold text-tertiary disabled:opacity-50"
              disabled={busyAll}
              onClick={() => void signOutAll()}
            >
              {labels.confirmSignOutAll}
            </button>
            <button
              type="button"
              className="rounded-lg px-3 py-1.5 text-xs font-bold text-on-surface-variant hover:text-on-surface"
              disabled={busyAll}
              onClick={() => setConfirmingSignOut(false)}
            >
              {labels.cancelSignOutAll}
            </button>
          </div>
        </div>

        {devices.length === 0 ? (
          <p className="text-sm text-on-surface-variant">{labels.gone}</p>
        ) : (
          grouped.map((group) => (
            <div key={group.type} className="mb-4 last:mb-0">
              <h3 className="text-[11px] font-bold uppercase tracking-wide text-on-surface-variant mb-1">
                {labels.typeNames[group.type]}
              </h3>
              <ul className="flex flex-col divide-y divide-outline-variant/20">
                {group.items.map((device) => (
                  <li key={device.id} className="flex items-center justify-between gap-4 py-3">
                    <div className="min-w-0">
                      {editingId === device.id ? (
                        <div className="flex items-center gap-2">
                          <input
                            value={draftName}
                            onChange={(event) => setDraftName(event.target.value)}
                            placeholder={labels.renamePlaceholder}
                            aria-label={labels.renamePlaceholder}
                            className="rounded-lg border border-outline-variant/30 bg-surface px-2 py-1 text-sm"
                          />
                          <button
                            type="button"
                            onClick={() => void saveName(device.id)}
                            disabled={busyId !== null}
                            className="rounded-lg bg-primary px-2 py-1 text-xs font-bold text-on-primary-container disabled:opacity-60"
                          >
                            {labels.save}
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="text-xs font-bold text-on-surface-variant"
                          >
                            {labels.cancel}
                          </button>
                        </div>
                      ) : (
                        <strong className="block text-sm text-on-surface">
                          {device.name}
                          {device.isCurrent ? ` · ${labels.thisDevice}` : ""}
                        </strong>
                      )}
                      <span className="text-xs text-on-surface-variant">
                        {labels.firstSeen.replace("{date}", formatDay(device.firstSeenAt))}
                        {" · "}
                        {labels.lastSeen.replace("{date}", formatDay(device.lastSeenAt))}
                        {device.lastIp ? ` · ${labels.maskedIp.replace("{ip}", device.lastIp)}` : ""}
                      </span>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      {editingId !== device.id && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(device.id);
                            setDraftName(device.name);
                          }}
                          className="rounded-xl border border-outline-variant/30 px-3 py-1.5 text-xs font-bold text-on-surface-variant hover:text-on-surface"
                        >
                          {labels.rename}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void signOutDevice(device.id)}
                        disabled={busyId !== null}
                        className="rounded-xl border border-outline-variant/30 px-3 py-1.5 text-xs font-bold text-tertiary hover:bg-tertiary/10 disabled:opacity-60"
                      >
                        {labels.signOut}
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ))
        )}
      </section>

      <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-5">
        <h2 className="font-headline text-sm font-bold text-on-surface mb-3">
          {historyLabels.title}
        </h2>

        {history.length === 0 ? (
          <p className="text-sm text-on-surface-variant">{historyLabels.empty}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-outline-variant/20">
            {history.map((row) => (
              <li key={row.id} className="flex items-center justify-between gap-4 py-2.5">
                <span className="min-w-0 text-sm text-on-surface">
                  {row.deviceName || historyLabels.unknownDevice}
                  <span className="text-on-surface-variant"> · {row.date}</span>
                </span>
                <span className="shrink-0 text-xs font-bold text-on-surface-variant">
                  {historyLabels.outcomes[row.outcome]}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
