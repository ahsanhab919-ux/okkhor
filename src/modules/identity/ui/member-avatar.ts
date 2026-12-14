/**
 * The member avatar identity — a small, curated, **generated** set of marks that stands in for the
 * portrait this app does not store. `PublicProfile`/`UserProfile` carry no image field, so an avatar
 * upload would need object storage (`ADR-003`/R2) that the platform does not have; instead every
 * surface derives the *same* stable mark from the member's own `id`/`displayName`. There is no
 * picker, no column, and no migration — the member's identity **is** the seed
 * ([profile-slice.md](../../../../docs/architecture/profile-slice.md) §4).
 *
 * Pure and framework-free, so a server component (`profile-hero.tsx`) and a hook-free chrome
 * component (`scholar-avatar.tsx`) can both render it and always agree.
 */

/** One entry of the curated Okkhor avatar set: a 135° gradient's two stops. */
export type MemberAvatarVariant = {
  /**
   * The gradient's light stop. Every stop in `MEMBER_AVATAR_VARIANTS` is dark enough that the white
   * initials (`MEMBER_AVATAR_INK`) clear WCAG AA for large bold text on **both** ends of the ramp.
   */
  from: string;
  /** The gradient's dark stop. */
  to: string;
};

/**
 * The curated set. Eight brand-adjacent hues — the app's blue first, then a supporting range — so a
 * member directory reads as a set of distinct marks rather than one repeated chip.
 */
export const MEMBER_AVATAR_VARIANTS: readonly MemberAvatarVariant[] = [
  { from: "#2563eb", to: "#1e40af" }, // Okkhor blue (the primary brand hue)
  { from: "#4f46e5", to: "#3730a3" }, // indigo
  { from: "#7c3aed", to: "#5b21b6" }, // violet
  { from: "#0d9488", to: "#0f766e" }, // teal
  { from: "#059669", to: "#047857" }, // emerald
  { from: "#ea580c", to: "#c2410c" }, // orange (the tertiary family)
  { from: "#e11d48", to: "#be123c" }, // rose
  { from: "#475569", to: "#334155" }, // graphite
];

/** The initials' colour — see `MemberAvatarVariant.from` for the contrast this relies on. */
export const MEMBER_AVATAR_INK = "#ffffff";

/**
 * A stable 32-bit FNV-1a hash of the seed string. Deterministic across renders, server and client
 * alike, so a member's mark never moves.
 */
export function memberAvatarSeed(source: string): number {
  let hash = 0x811c9dc5;

  for (let index = 0; index < source.length; index += 1) {
    hash ^= source.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }

  return hash >>> 0;
}

/** The set entry a given member always gets, picked by hashing their `id`/`displayName`. */
export function pickMemberAvatar(source: string): MemberAvatarVariant {
  const index = memberAvatarSeed(source) % MEMBER_AVATAR_VARIANTS.length;

  return MEMBER_AVATAR_VARIANTS[index];
}

/** The one-letter-per-word monogram (max two); the single source for every initials mark. */
export function memberAvatarInitials(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part.charAt(0).toUpperCase())
      .join("") || "?"
  );
}

/** The `background-image` every avatar surface paints, so the hero and the chrome cannot drift. */
export function memberAvatarBackground(variant: MemberAvatarVariant): string {
  return `linear-gradient(135deg, ${variant.from}, ${variant.to})`;
}
