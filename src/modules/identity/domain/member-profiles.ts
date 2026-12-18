import { z } from "zod";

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
  createdAt: string;
  updatedAt: string;
};

export const createMemberProfileSchema = z.object({
  name: z.string().trim().min(1, "Profile name is required.").max(40, "Profile name is too long."),
  avatarKey: z.enum(PROFILE_AVATAR_KEYS).default("scholar"),
  isKids: z.boolean().default(false),
  preferredDevices: z.array(z.enum(PROFILE_DEVICES)).min(1).default(["web"]),
});

export const updateMemberProfileSchema = z.object({
  name: z.string().trim().min(1, "Profile name is required.").max(40, "Profile name is too long.").optional(),
  avatarKey: z.enum(PROFILE_AVATAR_KEYS).optional(),
  isKids: z.boolean().optional(),
  preferredDevices: z.array(z.enum(PROFILE_DEVICES)).min(1).optional(),
});

/** Maps membership tier to maximum allowed profiles (Netflix-style household cap). */
export function maxProfilesForTier(tier: string | undefined | null): number {
  if (tier === "premium") return 5;
  if (tier === "mobile") return 1;
  return 3;
}
