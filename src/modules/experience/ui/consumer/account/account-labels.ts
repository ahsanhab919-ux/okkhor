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
