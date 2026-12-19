import { z } from "zod";

import { PROFILE_AVATAR_KEYS, PROFILE_DEVICES } from "./member-profile-types";

export {
  maxProfilesForTier,
  PROFILE_AVATAR_KEYS,
  PROFILE_DEVICES,
  type MemberSubProfile,
  type ProfileAvatarKey,
  type ProfileDevice,
} from "./member-profile-types";

export const profilePinSchema = z
  .string()
  .regex(/^\d{4}$/, "Profile PIN must be exactly 4 digits.");

export const createMemberProfileSchema = z.object({
  name: z.string().trim().min(1, "Profile name is required.").max(40, "Profile name is too long."),
  avatarKey: z.enum(PROFILE_AVATAR_KEYS).default("scholar"),
  isKids: z.boolean().default(false),
  preferredDevices: z.array(z.enum(PROFILE_DEVICES)).min(1).default(["web"]),
  pin: profilePinSchema.nullable().optional(),
});

export const updateMemberProfileSchema = z.object({
  name: z.string().trim().min(1, "Profile name is required.").max(40, "Profile name is too long.").optional(),
  avatarKey: z.enum(PROFILE_AVATAR_KEYS).optional(),
  isKids: z.boolean().optional(),
  preferredDevices: z.array(z.enum(PROFILE_DEVICES)).min(1).optional(),
  pin: profilePinSchema.nullable().optional(),
});

export const verifyMemberProfilePinSchema = z.object({
  pin: profilePinSchema,
});
