import Link from "next/link";
import React from "react";

export type SettingsSectionKey = "account" | "security";

const SECTIONS: { key: SettingsSectionKey; href: string; label: string }[] = [
  { key: "account", href: "/settings", label: "Account" },
  { key: "security", href: "/settings/security", label: "Security" },
];

/**
 * The settings sub-nav shared by `/settings` and `/settings/security`, aligned to the Stitch member
 * settings screen's section list. The design also lists Notifications, Appearance, and Billing;
 * Notifications and Appearance are sections of the Account page and Billing has no payments provider
 * behind it, so only the two real destinations appear (`security-settings-slice.md` §4, §13).
 */
export function SettingsNav({ active }: { active: SettingsSectionKey }) {
  return (
    <nav aria-label="Settings sections" className="settings-nav">
      {SECTIONS.map((section) => (
        <Link
          aria-current={section.key === active ? "page" : undefined}
          className={`settings-nav__link${section.key === active ? " settings-nav__link--active" : ""}`}
          href={section.href}
          key={section.key}
        >
          {section.label}
        </Link>
      ))}
    </nav>
  );
}
