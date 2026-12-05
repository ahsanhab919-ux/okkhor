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

/** The pre-resolved copy for the `/account/devices` island. */
export type AccountDeviceLabels = {
  title: string;
  lead: string;
  thisDevice: string;
  firstSeen: string;
  lastSeen: string;
  maskedIp: string;
  rename: string;
  renamePlaceholder: string;
  save: string;
  cancel: string;
  renamed: string;
  renameFailed: string;
  signOut: string;
  signOutAll: string;
  signOutAllHint: string;
  signedOut: string;
  signOutFailed: string;
  allSignedOut: string;
  gone: string;
  /** Device-type display names, keyed by device-type code. */
  typeNames: Record<"phone" | "tablet" | "computer" | "tv" | "other", string>;
};

/** The pre-resolved copy for the login-history list. */
export type AccountHistoryLabels = {
  title: string;
  empty: string;
  unknownDevice: string;
  outcomes: Record<"active" | "signed_out" | "revoked" | "expired", string>;
};

/** One login-history row, date pre-formatted. */
export type HistoryRowView = {
  id: string;
  date: string;
  deviceName: string;
  outcome: "active" | "signed_out" | "revoked" | "expired";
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
