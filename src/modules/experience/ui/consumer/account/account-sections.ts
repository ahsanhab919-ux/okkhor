export type AccountSectionKey =
  | "overview"
  | "profile"
  | "plan"
  | "membership"
  | "devices"
  | "security"
  | "notifications"
  | "preferences";

export type AccountSection = {
  key: AccountSectionKey;
  href: string;
  icon: string;
  labelKey: `account.nav.${AccountSectionKey}`;
};

/** The Hub sub-nav, in display order. Consumed by `AccountNav` and the shell account menu. */
export const ACCOUNT_SECTIONS: readonly AccountSection[] = [
  { key: "overview", href: "/account/overview", icon: "home", labelKey: "account.nav.overview" },
  { key: "profile", href: "/account/profile", icon: "person", labelKey: "account.nav.profile" },
  { key: "plan", href: "/account/plan", icon: "workspace_premium", labelKey: "account.nav.plan" },
  { key: "membership", href: "/account/membership", icon: "card_membership", labelKey: "account.nav.membership" },
  { key: "devices", href: "/account/devices", icon: "devices", labelKey: "account.nav.devices" },
  { key: "security", href: "/account/security", icon: "lock", labelKey: "account.nav.security" },
  { key: "notifications", href: "/account/notifications", icon: "notifications", labelKey: "account.nav.notifications" },
  { key: "preferences", href: "/account/preferences", icon: "tune", labelKey: "account.nav.preferences" },
];
