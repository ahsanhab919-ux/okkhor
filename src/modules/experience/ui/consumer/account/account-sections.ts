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
};

/** The Hub sections, in display order. Consumed by the shell account menu dropdown. */
export const ACCOUNT_SECTIONS: readonly AccountSection[] = [
  { key: "overview", href: "/account/overview", icon: "home" },
  { key: "profile", href: "/account/profile", icon: "person" },
  { key: "plan", href: "/account/plan", icon: "workspace_premium" },
  { key: "membership", href: "/account/membership", icon: "card_membership" },
  { key: "devices", href: "/account/devices", icon: "devices" },
  { key: "security", href: "/account/security", icon: "lock" },
  { key: "notifications", href: "/account/notifications", icon: "notifications" },
  { key: "preferences", href: "/account/preferences", icon: "tune" },
];
