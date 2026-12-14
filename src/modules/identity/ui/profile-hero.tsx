import React from "react";

import type { PublicProfile } from "@/src/modules/identity/domain/auth-types";
import {
  MEMBER_AVATAR_INK,
  memberAvatarBackground,
  memberAvatarInitials,
  pickMemberAvatar,
} from "@/src/modules/identity/ui/member-avatar";

/** The localized copy the member hero needs, resolved server-side (`ADR-002`). */
export type ProfileHeroLabels = {
  /** A `{date}`-tagged template for the member-since line. */
  memberSince: string;
  /** The placeholder shown to the owner when they have not written a bio yet. */
  bioEmpty: string;
  /** The chip label marking an approved scholar. */
  verificationBadge: string;
  /** The heading for the degrees list. */
  degreesLabel: string;
  /** The label for the owner-only locale line. */
  localeLabel: string;
};

function roleLabel(role: string) {
  return role.charAt(0).toUpperCase() + role.slice(1);
}

/**
 * The member hero: an initials avatar in a curated deterministic Okkhor hue, the display name, the
 * member's bio, the role line, a "verified scholar" chip plus the approved degree list when
 * `profile.scholar` is present, and the member-since date. Rendered by both `/account/profile` and
 * `/u/[id]` so a profile has exactly one identity header (`member-profile-slice.md` §8). It renders
 * only the `PublicProfile` view, so it can never show an email, phone number, or password metadata
 * (`WP4 §6`). `locale` is the owner's own language tag and is shown only when `isOwner` (`WP4 §6`).
 */
export function ProfileHero({
  profile,
  locale,
  labels,
  isOwner,
  eyebrow,
}: {
  profile: PublicProfile;
  locale: string | null;
  labels: ProfileHeroLabels;
  isOwner: boolean;
  eyebrow?: string;
}) {
  const bio = profile.bio?.trim();
  // The mark is derived from the member's own id/name — no portrait field, no picker (`§4`).
  const avatar = pickMemberAvatar(profile.id || profile.displayName);

  return (
    <header className="profile-hero flex items-start gap-4 border-b border-outline-variant/25 pb-6">
      <span
        aria-hidden="true"
        className="profile-hero__avatar inline-flex h-[74px] w-[74px] shrink-0 items-center justify-center rounded-full text-2xl font-extrabold tracking-tight ring-1 ring-outline-variant/40 max-sm:h-[62px] max-sm:w-[62px] max-sm:text-xl"
        style={{ backgroundImage: memberAvatarBackground(avatar), color: MEMBER_AVATAR_INK }}
      >
        {memberAvatarInitials(profile.displayName)}
      </span>

      <div className="profile-hero__body">
        {eyebrow ? (
          <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-primary mb-1">
            {eyebrow}
          </p>
        ) : null}
        <h1 className="profile-hero__name">{profile.displayName}</h1>
        <p className="profile-hero__role">{profile.roles.map(roleLabel).join(" · ")}</p>

        {bio ? (
          <p className="profile-hero__bio">{bio}</p>
        ) : isOwner ? (
          <p className="profile-hero__bio profile-hero__bio--empty">{labels.bioEmpty}</p>
        ) : null}

        {profile.scholar ? (
          <div className="profile-hero__scholar">
            <span className="profile-hero__badge">{labels.verificationBadge}</span>
            <dl className="profile-hero__degrees">
              <dt>{labels.degreesLabel}</dt>
              {profile.scholar.degrees.map((degree, index) => (
                <dd key={`${degree.degreeType}-${degree.institution}-${degree.year}-${index}`}>
                  {[degree.degreeType, degree.institution, degree.year].filter(Boolean).join(" · ")}
                </dd>
              ))}
            </dl>
          </div>
        ) : null}

        <p className="profile-hero__since">
          {labels.memberSince.replace("{date}", profile.createdAt.slice(0, 10))}
        </p>

        {isOwner && locale ? (
          <p className="profile-hero__locale">
            {labels.localeLabel}: {locale}
          </p>
        ) : null}
      </div>
    </header>
  );
}
