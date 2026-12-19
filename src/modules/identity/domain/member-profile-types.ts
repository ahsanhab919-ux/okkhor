export const PROFILE_DEVICES = ["mobile", "desktop", "web", "tv"] as const;
export type ProfileDevice = (typeof PROFILE_DEVICES)[number];

export const PROFILE_AVATAR_KEYS = ["scholar", "ocean", "amber", "emerald", "violet"] as const;
export type ProfileAvatarKey = (typeof PROFILE_AVATAR_KEYS)[number];

export type MemberSubProfile = {
  id: string;
  userId: string;
  name: string;
  avatarKey: ProfileAvatarKey;
  isKids: boolean;
  preferredDevices: ProfileDevice[];
  isDefault: boolean;
  hasPin: boolean;
  createdAt: string;
  updatedAt: string;
};

/** Maps membership tier to maximum allowed profiles (Netflix-style household cap). */
export function maxProfilesForTier(tier: string | undefined | null): number {
  if (tier === "premium") return 5;
  if (tier === "mobile") return 1;
  return 3;
}
