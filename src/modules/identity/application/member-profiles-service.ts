import { compare, hash } from "bcryptjs";

import { AuthError } from "../domain/auth-errors";
import {
  createMemberProfileSchema,
  maxProfilesForTier,
  updateMemberProfileSchema,
  verifyMemberProfilePinSchema,
  type MemberSubProfile,
} from "../domain/member-profiles";
import {
  deleteProfileRow,
  getProfilePinHash,
  insertProfile,
  listProfilesByUserId,
  updateProfileRow,
} from "../infrastructure/member-profiles-repository";

const PIN_SALT_ROUNDS = process.env.NODE_ENV === "test" ? 4 : 10;

/**
 * Returns the number of sub-profiles for a member, defaulting to `1` when none have been seeded
 * yet or when profile storage is unavailable.
 */
export async function countMemberProfiles(userId: string): Promise<number> {
  try {
    const profiles = await listProfilesByUserId(userId);
    return profiles.length > 0 ? profiles.length : 1;
  } catch {
    return 1;
  }
}

/**
 * Ensures the member always has at least their primary default profile, seeded from their
 * account displayName on first read.
 */
export async function listMemberProfiles(
  userId: string,
  defaultName: string,
  tier?: string | null,
): Promise<{ profiles: MemberSubProfile[]; maxProfiles: number }> {
  let profiles = await listProfilesByUserId(userId);
  if (profiles.length === 0) {
    const seeded = await insertProfile(userId, {
      name: defaultName.trim() || "Primary Scholar",
      avatarKey: "scholar",
      isKids: false,
      preferredDevices: ["web"],
      isDefault: true,
    });
    profiles = [seeded];
  }

  return { profiles, maxProfiles: maxProfilesForTier(tier) };
}

export async function createMemberProfile(
  userId: string,
  defaultName: string,
  tier: string | undefined | null,
  rawInput: unknown,
): Promise<MemberSubProfile> {
  const parsed = createMemberProfileSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new AuthError(
      parsed.error.issues[0]?.message ?? "Invalid profile input.",
      "AUTH_VALIDATION_FAILED",
      400,
    );
  }

  const { profiles, maxProfiles } = await listMemberProfiles(userId, defaultName, tier);
  if (profiles.length >= maxProfiles) {
    throw new AuthError(
      `Your current plan allows up to ${maxProfiles} profile(s). Upgrade to add more.`,
      "AUTH_FORBIDDEN",
      403,
    );
  }

  const { pin, ...profileFields } = parsed.data;
  const pinHash = typeof pin === "string" ? await hash(pin, PIN_SALT_ROUNDS) : null;

  return insertProfile(userId, {
    ...profileFields,
    isDefault: false,
    pinHash,
  });
}

export async function updateMemberProfile(
  userId: string,
  profileId: string,
  rawInput: unknown,
): Promise<MemberSubProfile> {
  const parsed = updateMemberProfileSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new AuthError(
      parsed.error.issues[0]?.message ?? "Invalid profile update.",
      "AUTH_VALIDATION_FAILED",
      400,
    );
  }

  const { pin, ...profileFields } = parsed.data;
  const pinHashPatch =
    pin === undefined
      ? {}
      : { pinHash: pin === null ? null : await hash(pin, PIN_SALT_ROUNDS) };

  const updated = await updateProfileRow(userId, profileId, {
    ...profileFields,
    ...pinHashPatch,
  });
  if (!updated) {
    throw new AuthError("Profile not found.", "AUTH_VALIDATION_FAILED", 404);
  }
  return updated;
}

export async function verifyMemberProfilePin(
  userId: string,
  profileId: string,
  rawInput: unknown,
): Promise<{ verified: true }> {
  const parsed = verifyMemberProfilePinSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new AuthError(
      parsed.error.issues[0]?.message ?? "Profile PIN must be exactly 4 digits.",
      "AUTH_VALIDATION_FAILED",
      400,
    );
  }

  const { exists, pinHash } = await getProfilePinHash(userId, profileId);
  if (!exists) {
    throw new AuthError("Profile not found.", "AUTH_VALIDATION_FAILED", 404);
  }

  if (!pinHash) {
    return { verified: true };
  }

  const matched = await compare(parsed.data.pin, pinHash);
  if (!matched) {
    throw new AuthError("Incorrect PIN.", "PROFILE_PIN_INVALID", 403);
  }

  return { verified: true };
}

export async function deleteMemberProfile(userId: string, profileId: string): Promise<void> {
  const profiles = await listProfilesByUserId(userId);
  const target = profiles.find((p) => p.id === profileId);
  if (!target) {
    throw new AuthError("Profile not found.", "AUTH_VALIDATION_FAILED", 404);
  }
  if (target.isDefault) {
    throw new AuthError("The primary profile cannot be deleted.", "AUTH_VALIDATION_FAILED", 400);
  }
  await deleteProfileRow(userId, profileId);
}
