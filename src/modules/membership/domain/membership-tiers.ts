import type { DeviceType } from "@/src/modules/identity/domain/device-classification";

export type MembershipTier = "mobile" | "standard" | "premium";
export type BillingTerm = "monthly" | "quarterly" | "annual";

export type MembershipTierPolicy = {
  tier: MembershipTier;
  rank: number; // 0..2 — for upgrade/downgrade comparisons
  label: string;
  maxConcurrentStreams: number;
  maxSignedInDevices: number;
  maxDownloads: number;
  allowedDeviceTypes: DeviceType[]; // playback allow-list
  maxVideoHeight: 720 | 1080 | 2160;
};

export const MEMBERSHIP_TIERS: Record<MembershipTier, MembershipTierPolicy> = {
  mobile: {
    tier: "mobile",
    rank: 0,
    label: "Mobile",
    maxConcurrentStreams: 1,
    maxSignedInDevices: 1,
    maxDownloads: 1,
    allowedDeviceTypes: ["phone", "tablet"],
    maxVideoHeight: 720,
  },
  standard: {
    tier: "standard",
    rank: 1,
    label: "Standard",
    maxConcurrentStreams: 2,
    maxSignedInDevices: 3,
    maxDownloads: 2,
    allowedDeviceTypes: ["phone", "tablet", "computer", "tv"],
    maxVideoHeight: 1080,
  },
  premium: {
    tier: "premium",
    rank: 2,
    label: "Premium",
    maxConcurrentStreams: 4,
    maxSignedInDevices: 6,
    maxDownloads: 6,
    allowedDeviceTypes: ["phone", "tablet", "computer", "tv", "other"],
    maxVideoHeight: 2160,
  },
};

/** Unknown/unset tiers resolve to `standard` — the safe display/limit default (legacy members, `D11`). */
export function resolveTierPolicy(
  tier: MembershipTier | string | undefined | null,
): MembershipTierPolicy {
  if (tier === "mobile" || tier === "standard" || tier === "premium") {
    return MEMBERSHIP_TIERS[tier];
  }
  return MEMBERSHIP_TIERS.standard;
}

/**
 * Playback device gate (`§4.5`, `D3`/`OD2`). An unclassified `other` device is **always allowed**
 * (fail-open, `D4`) so a UA-classification failure can never lock a member out. Only confidently
 * classified types are checked against the tier allow-list — Mobile therefore blocks playback on
 * `computer`/`tv` while still allowing browsing, saving and free titles on any device (`D6`).
 */
export function canPlayOnDevice(
  tier: MembershipTier | string | undefined | null,
  deviceType: DeviceType,
): boolean {
  if (deviceType === "other") return true;
  return resolveTierPolicy(tier).allowedDeviceTypes.includes(deviceType);
}
