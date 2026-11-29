import Link from "next/link";
import React from "react";

export type SettingsSectionKey = "account" | "security";

const SECTIONS: { key: SettingsSectionKey; href: string; labelKey: "account" | "security" }[] = [
  { key: "account", href: "/settings", labelKey: "account" },
  { key: "security", href: "/settings/security", labelKey: "security" },
];

/** The localized settings sub-nav copy, resolved server-side and passed in as plain strings. */
export type SettingsNavLabels = {
  ariaLabel: string;
  account: string;
  security: string;
};

/**
 * The settings sub-nav shared by `/settings` and `/settings/security`, aligned to the Stitch member
 * settings screen's section list. The design also lists Notifications, Appearance, and Billing;
 * Notifications and Appearance are sections of the Account page and Billing has no payments provider
 * behind it, so only the two real destinations appear (`security-settings-slice.md` §4, §13).
 */
export function SettingsNav({ active, labels }: { active: SettingsSectionKey; labels: SettingsNavLabels }) {
  return (
    <nav aria-label={labels.ariaLabel} className="settings-nav">
      {SECTIONS.map((section) => (
        <Link
          aria-current={section.key === active ? "page" : undefined}
          className={`settings-nav__link${section.key === active ? " settings-nav__link--active" : ""}`}
          href={section.href}
          key={section.key}
        >
          {labels[section.labelKey]}
        </Link>
      ))}
    </nav>
  );
}
