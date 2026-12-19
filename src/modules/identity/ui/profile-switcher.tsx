"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import React, { useEffect, useState } from "react";

import type { Locale } from "@/src/modules/platform/domain/locale";
import { localizePath } from "@/src/modules/platform/domain/locale-path";

import { resolveSafeNextPath } from "../domain/auth-navigation";
import type { MemberSubProfile, ProfileAvatarKey } from "../domain/member-profile-types";

type ProfileWithPin = MemberSubProfile & { hasPin?: boolean };

export const ACTIVE_PROFILE_COOKIE = "okkhor_profile";
export const ACTIVE_PROFILE_STORAGE_KEY = "okkhor:active-profile";

const AVATAR_SURFACE: Record<ProfileAvatarKey, string> = {
  scholar: "bg-primary/15 text-primary border-primary/30",
  ocean: "bg-sky-500/15 text-sky-700 dark:text-sky-400 border-sky-500/30",
  amber: "bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30",
  emerald: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30",
  violet: "bg-violet-500/15 text-violet-700 dark:text-violet-400 border-violet-500/30",
};

function initialsFor(name: string): string {
  const cleaned = name.trim();
  if (!cleaned) return "OK";
  const parts = cleaned.split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0][0] ?? ""}${parts[1][0] ?? ""}`.toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}

/**
 * Netflix-style "Who's watching?" profile picker: lets a signed-in member switch between
 * household/study sub-profiles, persists the selection in `okkhor_profile`, and lands on
 * the requested destination (default `/archive`).
 */
export function ProfileSwitcher({
  profiles,
  maxProfiles,
  initialActiveProfileId,
  locale,
  nextPath,
}: {
  profiles: ProfileWithPin[];
  maxProfiles: number;
  initialActiveProfileId?: string;
  locale: Locale;
  nextPath?: string | null;
}) {
  const router = useRouter();
  const [selectedId, setSelectedId] = useState(
    initialActiveProfileId ?? profiles.find((p) => p.isDefault)?.id ?? profiles[0]?.id ?? "",
  );
  const [pinTarget, setPinTarget] = useState<ProfileWithPin | null>(null);
  const [pinValue, setPinValue] = useState("");
  const [pinError, setPinError] = useState("");
  const [verifyingPin, setVerifyingPin] = useState(false);
  const [enteringProfile, setEnteringProfile] = useState<ProfileWithPin | null>(null);

  const destination = localizePath(locale, resolveSafeNextPath(nextPath, "/archive"));
  const manageHref = localizePath(locale, "/account/profile");

  useEffect(() => {
    if (!pinTarget) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setPinTarget(null);
        setPinValue("");
        setPinError("");
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [pinTarget]);

  function activateProfile(profile: ProfileWithPin) {
    setSelectedId(profile.id);
    setEnteringProfile(profile);
    document.cookie = `${ACTIVE_PROFILE_COOKIE}=${encodeURIComponent(profile.id)}; path=/; max-age=31536000; samesite=lax`;
    try {
      window.localStorage.setItem(ACTIVE_PROFILE_STORAGE_KEY, profile.id);
    } catch {
      // Storage unavailable; cookie already carries the active profile.
    }
    router.replace(destination);
    router.refresh();
  }

  function selectProfile(profile: ProfileWithPin) {
    if (profile.hasPin) {
      setPinTarget(profile);
      setPinValue("");
      setPinError("");
      return;
    }

    activateProfile(profile);
  }

  async function handlePinSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!pinTarget || verifyingPin) return;

    const trimmed = pinValue.trim();
    if (!/^\d{4}$/.test(trimmed)) {
      setPinError("Your PIN must be 4 numbers.");
      return;
    }

    setVerifyingPin(true);
    setPinError("");

    try {
      const response = await fetch(`/api/account/profiles/${pinTarget.id}/verify-pin`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin: trimmed }),
      });

      const payload = (await response.json().catch(() => undefined)) as
        | { verified?: boolean; error?: { message?: string }; message?: string }
        | undefined;

      if (!response.ok || payload?.verified === false) {
        setPinError("Incorrect PIN.");
        setPinValue("");
        return;
      }

      const target = pinTarget;
      setPinTarget(null);
      setPinValue("");
      activateProfile(target);
    } catch {
      setPinError("Incorrect PIN.");
    } finally {
      setVerifyingPin(false);
    }
  }

  return (
    <section
      aria-labelledby="profile-switcher-heading"
      className="mx-auto flex w-full max-w-4xl flex-col items-center px-4 py-12 text-center sm:py-16"
    >
      <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-primary">
        Household &amp; study profiles
      </p>
      <h1
        id="profile-switcher-heading"
        className="mt-2 font-headline text-3xl font-extrabold tracking-tight text-on-surface sm:text-4xl"
      >
        Who&apos;s watching?
      </h1>
      <p className="mt-2 max-w-md text-sm text-on-surface-variant">
        Choose a profile to continue to the archive, or manage your household profiles.
      </p>

      <div className="mt-10 grid w-full max-w-3xl grid-cols-2 gap-4 sm:grid-cols-3 md:flex md:flex-wrap md:justify-center md:gap-6">
        {profiles.map((profile) => {
          const isActive = profile.id === selectedId;
          const avatarClass = AVATAR_SURFACE[profile.avatarKey] ?? AVATAR_SURFACE.scholar;

          return (
            <button
              key={profile.id}
              type="button"
              onClick={() => selectProfile(profile)}
              aria-pressed={isActive}
              className={`group flex flex-col items-center rounded-2xl border p-4 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:w-40 ${
                isActive
                  ? "border-primary bg-primary/5 shadow-sm"
                  : "border-outline-variant/30 bg-surface-container-low hover:border-primary/60 hover:bg-surface-container"
              }`}
            >
              <span
                aria-hidden="true"
                className={`flex h-20 w-20 items-center justify-center rounded-2xl border text-2xl font-extrabold tracking-tight transition-transform group-hover:scale-105 ${avatarClass}`}
              >
                {initialsFor(profile.name)}
              </span>

              <span className="mt-3 line-clamp-1 text-sm font-bold text-on-surface">
                {profile.name}
              </span>

              <div className="mt-1.5 flex flex-wrap items-center justify-center gap-1">
                {profile.isDefault && (
                  <span className="rounded-full bg-surface-container-high px-2 py-0.5 text-[10px] font-bold text-on-surface-variant">
                    Primary
                  </span>
                )}
                {profile.isKids && (
                  <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-400">
                    Kids
                  </span>
                )}
                {isActive && (
                  <span className="rounded-full bg-primary/15 px-2 py-0.5 text-[10px] font-bold text-primary">
                    Active
                  </span>
                )}
                {profile.hasPin && (
                  <span
                    aria-label="PIN locked"
                    className="inline-flex items-center gap-0.5 rounded-full bg-surface-container-high px-2 py-0.5 text-[10px] font-bold text-on-surface-variant"
                  >
                    <span aria-hidden="true" className="material-symbols-outlined text-[12px] leading-none">
                      lock
                    </span>
                    PIN
                  </span>
                )}
              </div>
            </button>
          );
        })}

        {profiles.length < maxProfiles && (
          <Link
            href={manageHref}
            className="group flex flex-col items-center justify-center rounded-2xl border border-dashed border-outline-variant/40 bg-surface-container-lowest p-4 text-on-surface-variant transition-colors hover:border-primary/60 hover:text-on-surface sm:w-40"
          >
            <span
              aria-hidden="true"
              className="flex h-20 w-20 items-center justify-center rounded-2xl border border-outline-variant/30 bg-surface-container text-3xl font-light"
            >
              +
            </span>
            <span className="mt-3 text-sm font-semibold">Add Profile</span>
            <span className="mt-1 text-[11px] text-on-surface-variant">
              {profiles.length} of {maxProfiles} used
            </span>
          </Link>
        )}
      </div>

      <div className="mt-10">
        <Link
          href={manageHref}
          className="inline-flex items-center gap-2 rounded-full border border-outline-variant/40 px-6 py-2.5 text-sm font-semibold text-on-surface transition-colors hover:border-primary hover:bg-surface-container"
        >
          Manage Profiles
        </Link>
      </div>

      {pinTarget ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          role="presentation"
        >
          <div
            aria-labelledby="profile-pin-modal-title"
            aria-modal="true"
            className="w-full max-w-sm rounded-2xl border border-outline-variant/40 bg-surface-container p-6 text-center shadow-2xl"
            role="dialog"
          >
            <p className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">
              {pinTarget.name}
            </p>
            <h2
              className="mt-2 font-headline text-xl font-extrabold text-on-surface"
              id="profile-pin-modal-title"
            >
              Enter your PIN to access this profile.
            </h2>

            <form className="mt-6 space-y-4" noValidate onSubmit={(event) => void handlePinSubmit(event)}>
              <div className="space-y-1.5">
                <input
                  aria-invalid={Boolean(pinError) || undefined}
                  aria-label="Profile PIN"
                  autoComplete="off"
                  autoFocus
                  className="w-full rounded-xl border border-outline-variant/50 bg-surface-container-low px-4 py-3 text-center font-mono text-2xl tracking-[0.5em] text-on-surface focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                  disabled={verifyingPin}
                  id="profile-pin-input"
                  inputMode="numeric"
                  maxLength={4}
                  onChange={(event) => {
                    setPinValue(event.target.value);
                    setPinError("");
                  }}
                  placeholder="••••"
                  type="password"
                  value={pinValue}
                />
                {pinError ? (
                  <p className="text-xs font-semibold text-error" role="alert">
                    {pinError}
                  </p>
                ) : null}
              </div>

              <div className="flex items-center justify-center gap-3">
                <button
                  className="rounded-xl bg-primary px-5 py-2.5 text-sm font-bold text-on-primary transition-opacity hover:opacity-95 disabled:opacity-50"
                  disabled={verifyingPin}
                  type="submit"
                >
                  {verifyingPin ? "Verifying…" : "Continue"}
                </button>
                <button
                  className="rounded-xl border border-outline-variant/40 bg-surface-container-high px-5 py-2.5 text-sm font-semibold text-on-surface transition-colors hover:bg-surface-container-highest"
                  disabled={verifyingPin}
                  onClick={() => {
                    setPinTarget(null);
                    setPinValue("");
                    setPinError("");
                  }}
                  type="button"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
      {enteringProfile ? (
        <div
          aria-live="polite"
          className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-6 bg-surface/95 backdrop-blur-sm"
          role="status"
        >
          <span
            className={`flex h-28 w-28 items-center justify-center rounded-2xl border text-3xl font-extrabold shadow-lg ${AVATAR_SURFACE[enteringProfile.avatarKey] ?? AVATAR_SURFACE.scholar}`}
          >
            {initialsFor(enteringProfile.name)}
          </span>
          {/* eslint-disable-next-line @next/next/no-img-element -- animated brand SVG loader */}
          <img
            alt=""
            className="h-10 w-10"
            height={40}
            src="/brand/okkhor-loader.svg"
            width={40}
          />
          <span className="sr-only">Opening {enteringProfile.name}…</span>
        </div>
      ) : null}
    </section>
  );
}
