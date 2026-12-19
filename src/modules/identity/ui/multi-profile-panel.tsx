"use client";

import React, { useEffect, useState } from "react";

import {
  PROFILE_AVATAR_KEYS,
  PROFILE_DEVICES,
  type MemberSubProfile,
  type ProfileAvatarKey,
  type ProfileDevice,
} from "../domain/member-profile-types";

type ProfileWithPin = MemberSubProfile & { hasPin?: boolean };

const DEVICE_META: Record<
  ProfileDevice,
  { label: string; icon: string; caption: string }
> = {
  mobile: { label: "Mobile", icon: "smartphone", caption: "Android & iOS phones or tablets" },
  desktop: { label: "Desktop", icon: "laptop_mac", caption: "Windows, macOS & Linux" },
  web: { label: "Web", icon: "language", caption: "Any modern browser" },
  tv: { label: "TV", icon: "tv", caption: "Smart TV & casting receivers" },
};

const AVATAR_COLORS: Record<ProfileAvatarKey, string> = {
  scholar: "bg-primary/20 text-primary border-primary/40",
  ocean: "bg-sky-500/20 text-sky-700 dark:text-sky-300 border-sky-500/40",
  amber: "bg-amber-500/20 text-amber-700 dark:text-amber-300 border-amber-500/40",
  emerald: "bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border-emerald-500/40",
  violet: "bg-violet-500/20 text-violet-700 dark:text-violet-300 border-violet-500/40",
};

export function MultiProfilePanel({
  mode = "profiles",
  nextStepHref,
  continueLabel = "Continue",
}: {
  mode?: "devices" | "profiles";
  nextStepHref?: string;
  continueLabel?: string;
}) {
  const [profiles, setProfiles] = useState<ProfileWithPin[]>([]);
  const [maxProfiles, setMaxProfiles] = useState(3);
  const [tier, setTier] = useState("standard");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const [newName, setNewName] = useState("");
  const [newAvatar, setNewAvatar] = useState<ProfileAvatarKey>("ocean");
  const [newIsKids, setNewIsKids] = useState(false);
  const [newDevices, setNewDevices] = useState<ProfileDevice[]>(["mobile", "desktop", "web"]);
  const [submitting, setSubmitting] = useState(false);
  const [editingPinProfileId, setEditingPinProfileId] = useState<string | null>(null);
  const [pinDraft, setPinDraft] = useState("");
  const [pinSaving, setPinSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/account/profiles", { credentials: "include" })
      .then(async (res) => {
        if (!res.ok) return;
        const data = (await res.json()) as {
          profiles?: MemberSubProfile[];
          maxProfiles?: number;
          tier?: string;
        };
        if (cancelled) return;
        setProfiles(data.profiles ?? []);
        setMaxProfiles(data.maxProfiles ?? 3);
        setTier(data.tier ?? "standard");
      })
      .catch(() => {
        // Ignore relative-URL fetch errors in jsdom/SSR test environments.
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const primaryProfile = profiles.find((p) => p.isDefault) ?? profiles[0];

  async function togglePrimaryDevice(device: ProfileDevice) {
    if (!primaryProfile) return;
    const current = primaryProfile.preferredDevices;
    const exists = current.includes(device);
    if (exists && current.length === 1) {
      setError("Select at least one device.");
      return;
    }
    const nextDevices = exists
      ? current.filter((d) => d !== device)
      : [...current, device];

    setError(null);
    setStatusMessage(null);
    const res = await fetch(`/api/account/profiles/${primaryProfile.id}`, {
      method: "PATCH",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ preferredDevices: nextDevices }),
    });
    if (!res.ok) {
      setError("Could not update device preferences.");
      return;
    }
    const data = (await res.json()) as { profile: MemberSubProfile };
    setProfiles((prev) => prev.map((p) => (p.id === data.profile.id ? data.profile : p)));
    setStatusMessage("Device preferences saved.");
  }

  async function handleCreateProfile(e: React.FormEvent) {
    e.preventDefault();
    if (!newName.trim() || submitting) return;
    setSubmitting(true);
    setError(null);
    setStatusMessage(null);

    try {
      const res = await fetch("/api/account/profiles", {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: newName.trim(),
          avatarKey: newAvatar,
          isKids: newIsKids,
          preferredDevices: newDevices,
        }),
      });
      const payload = (await res.json()) as { profile?: MemberSubProfile; message?: string };
      if (!res.ok || !payload.profile) {
        setError(payload.message ?? "Could not create profile.");
        return;
      }
      setProfiles((prev) => [...prev, payload.profile!]);
      setNewName("");
      setNewIsKids(false);
      setStatusMessage(`Added profile "${payload.profile.name}".`);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDeleteProfile(profileId: string) {
    setError(null);
    setStatusMessage(null);
    const res = await fetch(`/api/account/profiles/${profileId}`, {
      method: "DELETE",
      credentials: "include",
    });
    if (!res.ok) {
      setError("Could not delete profile.");
      return;
    }
    setProfiles((prev) => prev.filter((p) => p.id !== profileId));
    setStatusMessage("Profile removed.");
  }

  async function handleSavePin(profile: ProfileWithPin) {
    const trimmed = pinDraft.trim();
    if (!/^\d{4}$/.test(trimmed)) {
      setError("Your PIN must be 4 numbers.");
      return;
    }

    setPinSaving(true);
    setError(null);
    setStatusMessage(null);

    try {
      const res = await fetch(`/api/account/profiles/${profile.id}`, {
        method: "PATCH",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ pin: trimmed }),
      });
      if (!res.ok) {
        setError("Could not update profile PIN.");
        return;
      }
      const data = (await res.json()) as { profile?: ProfileWithPin };
      setProfiles((prev) =>
        prev.map((p) => (p.id === profile.id ? { ...(data.profile ?? p), hasPin: true } : p)),
      );
      setEditingPinProfileId(null);
      setPinDraft("");
      setStatusMessage(`PIN saved for "${profile.name}".`);
    } finally {
      setPinSaving(false);
    }
  }

  async function handleClearPin(profile: ProfileWithPin) {
    setPinSaving(true);
    setError(null);
    setStatusMessage(null);

    try {
      const res = await fetch(`/api/account/profiles/${profile.id}`, {
        method: "PATCH",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ pin: null }),
      });
      if (!res.ok) {
        setError("Could not remove profile PIN.");
        return;
      }
      const data = (await res.json()) as { profile?: ProfileWithPin };
      setProfiles((prev) =>
        prev.map((p) => (p.id === profile.id ? { ...(data.profile ?? p), hasPin: false } : p)),
      );
      setEditingPinProfileId(null);
      setPinDraft("");
      setStatusMessage(`PIN removed for "${profile.name}".`);
    } finally {
      setPinSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="rounded-2xl border border-outline-variant/40 bg-surface-container p-6 text-sm text-on-surface-variant">
        Loading profiles…
      </div>
    );
  }

  if (mode === "devices") {
    const selected = primaryProfile?.preferredDevices ?? ["web"];
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {PROFILE_DEVICES.map((device) => {
            const meta = DEVICE_META[device];
            const active = selected.includes(device);
            return (
              <button
                key={device}
                type="button"
                aria-pressed={active}
                onClick={() => void togglePrimaryDevice(device)}
                className={`flex flex-col items-start gap-2 rounded-2xl border p-5 text-left transition-all ${
                  active
                    ? "border-primary bg-primary/10 text-on-surface ring-1 ring-primary"
                    : "border-outline-variant/40 bg-surface-container text-on-surface-variant hover:border-primary/50"
                }`}
              >
                <div className="flex w-full items-center justify-between">
                  <span className="material-symbols-outlined text-2xl text-primary">
                    {meta.icon}
                  </span>
                  <span
                    className={`material-symbols-outlined text-lg ${
                      active ? "text-primary" : "text-outline-variant"
                    }`}
                  >
                    {active ? "check_circle" : "radio_button_unchecked"}
                  </span>
                </div>
                <span className="font-headline text-base font-bold text-on-surface">
                  {meta.label}
                </span>
                <span className="text-xs text-on-surface-variant">{meta.caption}</span>
              </button>
            );
          })}
        </div>

        {error ? <p className="text-xs font-semibold text-error">{error}</p> : null}
        {statusMessage ? <p className="text-xs font-semibold text-success">{statusMessage}</p> : null}

        {nextStepHref ? (
          <div>
            <a
              href={nextStepHref}
              className="inline-flex items-center justify-center rounded-xl bg-primary px-6 py-3 text-sm font-bold text-on-primary transition-opacity hover:opacity-95"
            >
              {continueLabel}
            </a>
          </div>
        ) : null}
      </div>
    );
  }

  const canAddMore = profiles.length < maxProfiles;

  return (
    <section
      aria-label="Household & study profiles"
      className="space-y-5 rounded-2xl border border-outline-variant/40 bg-surface-container p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-headline text-base font-bold text-on-surface">
            Who will be watching Okkhor?
          </h3>
          <p className="text-xs text-on-surface-variant">
            Using {profiles.length} of {maxProfiles} profiles on your{" "}
            <span className="font-semibold capitalize">{tier}</span> plan (mobile, desktop, web &amp; TV).
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {profiles.map((p) => {
          const isEditingPin = editingPinProfileId === p.id;
          return (
            <div
              key={p.id}
              className="flex flex-col gap-3 rounded-xl border border-outline-variant/30 bg-surface-container-low p-3.5"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full border font-headline text-sm font-extrabold ${AVATAR_COLORS[p.avatarKey]}`}
                  >
                    {p.name.slice(0, 2).toUpperCase()}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-on-surface">
                      {p.name}
                      {p.isDefault ? (
                        <span className="ml-2 rounded bg-primary/15 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                          Primary
                        </span>
                      ) : null}
                      {p.isKids ? (
                        <span className="ml-1.5 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                          Kids
                        </span>
                      ) : null}
                      {p.hasPin ? (
                        <span className="ml-1.5 inline-flex items-center gap-0.5 rounded bg-surface-container-high px-1.5 py-0.5 text-[10px] font-semibold text-on-surface-variant">
                          <span aria-hidden="true" className="material-symbols-outlined text-[11px] leading-none">
                            lock
                          </span>
                          PIN
                        </span>
                      ) : null}
                    </p>
                    <p className="truncate text-[11px] text-on-surface-variant">
                      {p.preferredDevices.map((d) => DEVICE_META[d].label).join(" · ")}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    aria-label={p.hasPin ? `Change PIN for ${p.name}` : `Set PIN for ${p.name}`}
                    onClick={() => {
                      if (isEditingPin) {
                        setEditingPinProfileId(null);
                        setPinDraft("");
                      } else {
                        setEditingPinProfileId(p.id);
                        setPinDraft("");
                        setError(null);
                      }
                    }}
                    className="rounded-lg px-2 py-1 text-[11px] font-semibold text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface"
                  >
                    {p.hasPin ? "Change PIN" : "Set PIN"}
                  </button>
                  {!p.isDefault ? (
                    <button
                      type="button"
                      aria-label={`Remove profile ${p.name}`}
                      onClick={() => void handleDeleteProfile(p.id)}
                      className="rounded-lg p-1.5 text-on-surface-variant hover:bg-error/15 hover:text-error"
                    >
                      <span className="material-symbols-outlined text-base">delete</span>
                    </button>
                  ) : null}
                </div>
              </div>

              {isEditingPin ? (
                <div className="flex flex-wrap items-center gap-2 border-t border-outline-variant/25 pt-2.5">
                  <input
                    aria-label={`4-digit PIN for ${p.name}`}
                    className="w-28 rounded-lg border border-outline-variant/50 bg-surface-container px-2.5 py-1.5 font-mono text-xs tracking-widest text-on-surface focus:border-primary focus:outline-none"
                    disabled={pinSaving}
                    inputMode="numeric"
                    maxLength={4}
                    onChange={(e) => setPinDraft(e.target.value)}
                    placeholder="4-digit PIN"
                    type="password"
                    value={pinDraft}
                  />
                  <button
                    className="rounded-lg bg-primary px-2.5 py-1.5 text-xs font-bold text-on-primary disabled:opacity-50"
                    disabled={pinSaving}
                    onClick={() => void handleSavePin(p)}
                    type="button"
                  >
                    Save PIN
                  </button>
                  {p.hasPin ? (
                    <button
                      className="rounded-lg border border-outline-variant/40 px-2.5 py-1.5 text-xs font-semibold text-error hover:bg-error/10 disabled:opacity-50"
                      disabled={pinSaving}
                      onClick={() => void handleClearPin(p)}
                      type="button"
                    >
                      Remove PIN
                    </button>
                  ) : null}
                  <button
                    className="rounded-lg px-2 py-1.5 text-xs font-semibold text-on-surface-variant hover:text-on-surface"
                    disabled={pinSaving}
                    onClick={() => {
                      setEditingPinProfileId(null);
                      setPinDraft("");
                    }}
                    type="button"
                  >
                    Cancel
                  </button>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>

      {canAddMore ? (
        <form onSubmit={(e) => void handleCreateProfile(e)} className="space-y-4 border-t border-outline-variant/30 pt-4">
          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-end">
            <label className="block space-y-1 text-xs font-semibold text-on-surface-variant">
              <span>Add a profile</span>
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g. Research Partner or Kids"
                maxLength={40}
                className="w-full rounded-xl border border-outline-variant/50 bg-surface-container-low px-3.5 py-2 text-sm text-on-surface focus:border-primary focus:outline-none"
              />
            </label>

            <label className="block space-y-1 text-xs font-semibold text-on-surface-variant">
              <span>Theme</span>
              <select
                value={newAvatar}
                onChange={(e) => setNewAvatar(e.target.value as ProfileAvatarKey)}
                className="rounded-xl border border-outline-variant/50 bg-surface-container-low px-3 py-2 text-sm text-on-surface"
              >
                {PROFILE_AVATAR_KEYS.map((key) => (
                  <option key={key} value={key}>
                    {key}
                  </option>
                ))}
              </select>
            </label>

            <button
              type="submit"
              disabled={!newName.trim() || submitting}
              className="rounded-xl bg-primary px-4 py-2 text-sm font-bold text-on-primary disabled:opacity-45"
            >
              {submitting ? "Adding…" : "Add Profile"}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs text-on-surface-variant">
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={newIsKids}
                onChange={(e) => setNewIsKids(e.target.checked)}
              />
              <span>Kids / Young Learner profile</span>
            </label>
            <span aria-hidden="true">·</span>
            <span className="font-semibold">Devices:</span>
            {PROFILE_DEVICES.map((d) => {
              const checked = newDevices.includes(d);
              return (
                <label key={d} className="inline-flex items-center gap-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() =>
                      setNewDevices((prev) =>
                        checked && prev.length > 1
                          ? prev.filter((item) => item !== d)
                          : checked
                            ? prev
                            : [...prev, d],
                      )
                    }
                  />
                  <span>{DEVICE_META[d].label}</span>
                </label>
              );
            })}
          </div>
        </form>
      ) : (
        <p className="text-xs text-on-surface-variant">
          You have reached the {maxProfiles}-profile limit for the{" "}
          <span className="font-semibold capitalize">{tier}</span> plan.
        </p>
      )}

      {error ? <p className="text-xs font-semibold text-error">{error}</p> : null}
      {statusMessage ? <p className="text-xs font-semibold text-success">{statusMessage}</p> : null}
    </section>
  );
}
