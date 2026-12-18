"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import type { Locale } from "@/src/modules/platform/domain/locale";
import { localizePath } from "@/src/modules/platform/domain/locale-path";

import { resolveSafeNextPath } from "../domain/auth-navigation";
import type { MemberSubProfile, ProfileAvatarKey } from "../domain/member-profile-types";

export const ACTIVE_PROFILE_COOKIE = "okkhor_profile";
export const ACTIVE_PROFILE_STORAGE_KEY = "okkhor:active-profile";

const AVATAR_SURFACE: Record<ProfileAvatarKey, string> = {
  scholar: "bg-primary/15 text-primary border-primary/30",
  ocean: "bg-sky-500/15 text-sky-400 border-sky-500/30",
  amber: "bg-amber-500/15 text-amber-400 border-amber-500/30",
  emerald: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30",
  violet: "bg-violet-500/15 text-violet-400 border-violet-500/30",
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
  profiles: MemberSubProfile[];
  maxProfiles: number;
  initialActiveProfileId?: string;
  locale: Locale;
  nextPath?: string | null;
}) {
  const router = useRouter();
  const [selectedId, setSelectedId] = useState(
    initialActiveProfileId ?? profiles.find((p) => p.isDefault)?.id ?? profiles[0]?.id ?? "",
  );

  const destination = localizePath(locale, resolveSafeNextPath(nextPath, "/archive"));
  const manageHref = localizePath(locale, "/account/profile");

  function selectProfile(profile: MemberSubProfile) {
    setSelectedId(profile.id);
    document.cookie = `${ACTIVE_PROFILE_COOKIE}=${encodeURIComponent(profile.id)}; path=/; max-age=31536000; samesite=lax`;
    try {
      window.localStorage.setItem(ACTIVE_PROFILE_STORAGE_KEY, profile.id);
    } catch {
      // Storage unavailable; cookie already carries the active profile.
    }
    router.replace(destination);
    router.refresh();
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
                  <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-400">
                    Kids
                  </span>
                )}
                {isActive && (
                  <span className="rounded-full bg-primary/15 px-2 py-0.5 text-[10px] font-bold text-primary">
                    Active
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
    </section>
  );
}
