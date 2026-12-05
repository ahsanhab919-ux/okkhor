import type { AccountSectionKey } from "./account-sections";

/** The Hub sub-nav copy, resolved server-side (`ADR-002`) and passed in as plain strings. */
export type AccountNavLabels = {
  ariaLabel: string;
} & Record<AccountSectionKey, string>;

/** The shell account-menu copy, resolved server-side. */
export type AccountMenuLabels = {
  ariaLabel: string;
  signOut: string;
  signingOut: string;
} & Record<AccountSectionKey, string>;

/** The interim `/account/devices` list copy, resolved server-side. */
export type AccountDevicesLabels = {
  activeSessions: string;
  started: string;
  expires: string;
  lastSeen: string;
  thisDevice: string;
  signOut: string;
  signedOut: string;
  signOutFailed: string;
  empty: string;
};

/** The pre-resolved copy for the `/account/plan` island; every string comes from the catalog. */
export type AccountPlanLabels = {
  currentTier: string;
  none: string;
  renewsOn: string;
  usage: string;
  usageDevices: string;
  usageStreams: string;
  limitDevices: string;
  limitStreams: string;
  limitDownloads: string;
  limitQuality: string;
  limitDeviceTypes: string;
  compare: string;
  subscribe: string;
  starting: string;
  checkoutFailed: string;
  unreachable: string;
  /** Tier display names, keyed by tier code. */
  tierNames: Record<"mobile" | "standard" | "premium", string>;
  /** Billing-term display names, keyed by term code. */
  termNames: Record<"monthly" | "quarterly" | "annual", string>;
  /** Device-type display names, keyed by device-type code. */
  deviceTypeNames: Record<"phone" | "tablet" | "computer" | "tv" | "other", string>;
};

/** One tier's fully-resolved comparison card — no policy objects cross into the client. */
export type TierCardView = {
  tier: "mobile" | "standard" | "premium";
  name: string;
  isCurrent: boolean;
  maxSignedInDevices: number;
  maxConcurrentStreams: number;
  maxDownloads: number;
  maxVideoHeight: number;
  /** Already mapped to display names via `deviceTypeNames`. */
  allowedDeviceTypes: string[];
  /** The tier's plans, price pre-formatted for display. */
  plans: { code: string; term: string; price: string }[];
};
