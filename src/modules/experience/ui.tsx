import Link from "next/link";
import React from "react";

import type { ChromeLabels, NavItem } from "@/src/modules/experience/site-content";

import { Icon } from "./ui/icon";
import { LocaleSwitch } from "./ui/locale-switch";

export { Icon };
export type { IconProps } from "./ui/icon";

export function BrandMark({ name }: { name: string }) {
  return (
    <div className="brand-mark">
      <span className="brand-mark__orb" aria-hidden="true" />
      <span>{name}</span>
    </div>
  );
}

type SidebarLabels = Pick<
  ChromeLabels,
  | "brandName"
  | "navigate"
  | "workspace"
  | "startResearch"
  | "feedback"
  | "settings"
  | "support"
  | "quickLogout"
  | "unreadNotifications"
  | "locale"
  | "localeLabel"
  | "localeEn"
  | "localeBn"
>;

export function AppSidebar({
  items,
  activeHref,
  onLogout,
  unreadCount = 0,
  labels,
}: {
  items: NavItem[];
  activeHref: string;
  onLogout?: () => void;
  /** The member's unread notifications, shown as a badge on the Notifications entry when > 0. */
  unreadCount?: number;
  labels: SidebarLabels;
}) {
  return (
    <aside className="app-sidebar">
      <BrandMark name={labels.brandName} />
      <div className="app-sidebar__section">
        <p className="sidebar-kicker">{labels.navigate}</p>
        {items.map((item) => (
          <Link
            key={item.label}
            className={`sidebar-link${item.href === activeHref ? " sidebar-link--active" : ""}`}
            href={item.href}
          >
            {item.label}
            {item.href === "/account/notifications" && unreadCount > 0 ? (
              <span
                className="sidebar-badge"
                aria-label={labels.unreadNotifications.replace("{count}", String(unreadCount))}
              >
                {unreadCount}
              </span>
            ) : null}
          </Link>
        ))}
      </div>
      <div className="app-sidebar__section">
        <p className="sidebar-kicker">{labels.workspace}</p>
        <Link className="sidebar-link" href="/scholar-verify">
          {labels.startResearch}
        </Link>
        <Link className="sidebar-link" href="/feedback">
          {labels.feedback}
        </Link>
        <Link className="sidebar-link" href="/settings">
          {labels.settings}
        </Link>
        <Link className="sidebar-link" href="/feedback">
          {labels.support}
        </Link>
      </div>
      <div className="app-sidebar__footer">
        <LocaleSwitch
          current={labels.locale}
          labels={{ label: labels.localeLabel, en: labels.localeEn, bn: labels.localeBn }}
        />
        <button className="quick-logout" onClick={onLogout} type="button">
          <Icon className="icon-sm" name="logout" />
          {labels.quickLogout}
        </button>
      </div>
    </aside>
  );
}
