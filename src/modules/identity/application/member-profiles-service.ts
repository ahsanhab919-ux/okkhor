import { AuthError } from "../domain/auth-errors";
import {
  createMemberProfileSchema,
  maxProfilesForTier,
  updateMemberProfileSchema,
  type MemberSubProfile,
} from "../domain/member-profiles";
import {
  deleteProfileRow,
  insertProfile,
  listProfilesByUserId,
  updateProfileRow,
} from "../infrastructure/member-profiles-repository";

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

  return insertProfile(userId, {
    ...parsed.data,
    isDefault: false,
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

  const updated = await updateProfileRow(userId, profileId, parsed.data);
  if (!updated) {
    throw new AuthError("Profile not found.", "AUTH_VALIDATION_FAILED", 404);
  }
  return updated;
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
