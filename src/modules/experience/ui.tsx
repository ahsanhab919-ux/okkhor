import Link from "next/link";
import React from "react";
import type { ReactNode, SVGProps } from "react";

import type { ChromeLabels, NavItem, StepRailLabels, VerificationStep } from "@/src/modules/experience/site-content";
import type { UserProfile } from "@/src/modules/identity/domain/auth-types";

import { LocaleSwitch } from "./ui/locale-switch";

type IconProps = SVGProps<SVGSVGElement> & {
  name:
    | "spark"
    | "play"
    | "book"
    | "community"
    | "scholar"
    | "search"
    | "settings"
    | "support"
    | "logout"
    | "arrow-right"
    | "arrow-up"
    | "arrow-down"
    | "shield"
    | "check"
    | "plus"
    | "bell"
    | "globe"
    | "calendar";
};

export function Icon({ name, ...props }: IconProps) {
  const shared = {
    fill: "none",
    stroke: "currentColor",
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    strokeWidth: 1.8,
    viewBox: "0 0 24 24",
  };

  switch (name) {
    case "spark":
      return (
        <svg aria-hidden="true" {...shared} {...props}>
          <path d="m12 3 1.8 4.9L19 9.7l-4.2 2.8 1.4 5-4.2-2.9-4.2 2.9 1.4-5L5 9.7l5.2-1.8Z" />
        </svg>
      );
    case "play":
      return (
        <svg aria-hidden="true" {...shared} {...props}>
          <circle cx="12" cy="12" r="9" />
          <path d="m10 8 6 4-6 4Z" />
        </svg>
      );
    case "book":
      return (
        <svg aria-hidden="true" {...shared} {...props}>
          <path d="M5 6.5A2.5 2.5 0 0 1 7.5 4H19v15H7.5A2.5 2.5 0 0 0 5 21Z" />
          <path d="M5 6.5V21" />
        </svg>
      );
    case "community":
      return (
        <svg aria-hidden="true" {...shared} {...props}>
          <path d="M8 12a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm8 1a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z" />
          <path d="M3.5 19a4.5 4.5 0 0 1 9 0M13 19a3.5 3.5 0 0 1 7 0" />
        </svg>
      );
    case "scholar":
      return (
        <svg aria-hidden="true" {...shared} {...props}>
          <path d="m3 9 9-5 9 5-9 5-9-5Z" />
          <path d="M7 11.5V16c0 1.7 2.2 3 5 3s5-1.3 5-3v-4.5" />
        </svg>
      );
    case "search":
      return (
        <svg aria-hidden="true" {...shared} {...props}>
          <circle cx="11" cy="11" r="6" />
          <path d="m20 20-4.2-4.2" />
        </svg>
      );
    case "settings":
      return (
        <svg aria-hidden="true" {...shared} {...props}>
          <path d="M12 8.5A3.5 3.5 0 1 0 12 15.5 3.5 3.5 0 0 0 12 8.5Z" />
          <path d="M19 12a7.6 7.6 0 0 0-.1-1.1l2-1.5-2-3.4-2.4 1a8 8 0 0 0-1.9-1.1L14.3 3h-4.6l-.3 2.9a8 8 0 0 0-1.9 1.1l-2.4-1-2 3.4 2 1.5A7.6 7.6 0 0 0 5 12c0 .4 0 .7.1 1.1l-2 1.5 2 3.4 2.4-1a8 8 0 0 0 1.9 1.1l.3 2.9h4.6l.3-2.9a8 8 0 0 0 1.9-1.1l2.4 1 2-3.4-2-1.5c.1-.4.1-.7.1-1.1Z" />
        </svg>
      );
    case "support":
      return (
        <svg aria-hidden="true" {...shared} {...props}>
          <path d="M4 13a8 8 0 1 1 16 0" />
          <path d="M4 13v3a2 2 0 0 0 2 2h1v-5H6a2 2 0 0 0-2 2Zm16 0v3a2 2 0 0 1-2 2h-1v-5h1a2 2 0 0 1 2 2Z" />
        </svg>
      );
    case "logout":
      return (
        <svg aria-hidden="true" {...shared} {...props}>
          <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
          <path d="M16 17l5-5-5-5" />
          <path d="M21 12H9" />
        </svg>
      );
    case "arrow-right":
      return (
        <svg aria-hidden="true" {...shared} {...props}>
          <path d="M5 12h14" />
          <path d="m13 6 6 6-6 6" />
        </svg>
      );
    case "arrow-up":
      return (
        <svg aria-hidden="true" {...shared} {...props}>
          <path d="M12 19V5" />
          <path d="m6 11 6-6 6 6" />
        </svg>
      );
    case "arrow-down":
      return (
        <svg aria-hidden="true" {...shared} {...props}>
          <path d="M12 5v14" />
          <path d="m6 13 6 6 6-6" />
        </svg>
      );
    case "shield":
      return (
        <svg aria-hidden="true" {...shared} {...props}>
          <path d="M12 3 5 6v5c0 4.5 2.9 8.4 7 9.9 4.1-1.5 7-5.4 7-9.9V6l-7-3Z" />
        </svg>
      );
    case "check":
      return (
        <svg aria-hidden="true" {...shared} {...props}>
          <path d="m5 12 4.2 4L19 7" />
        </svg>
      );
    case "plus":
      return (
        <svg aria-hidden="true" {...shared} {...props}>
          <path d="M12 5v14M5 12h14" />
        </svg>
      );
    case "bell":
      return (
        <svg aria-hidden="true" {...shared} {...props}>
          <path d="M6 16v-5a6 6 0 0 1 12 0v5l1.5 2.5H4.5L6 16Z" />
          <path d="M10 20a2 2 0 0 0 4 0" />
        </svg>
      );
    case "globe":
      return (
        <svg aria-hidden="true" {...shared} {...props}>
          <circle cx="12" cy="12" r="9" />
          <path d="M3 12h18" />
          <path d="M12 3c2.5 2.6 3.8 5.7 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.7-3.8-9S9.5 5.6 12 3Z" />
        </svg>
      );
    case "calendar":
      return (
        <svg aria-hidden="true" {...shared} {...props}>
          <rect x="4" y="5" width="16" height="15" rx="2" />
          <path d="M4 9h16" />
          <path d="M8 3v4M16 3v4" />
        </svg>
      );
  }
}

export function BrandMark({ name }: { name: string }) {
  return (
    <div className="brand-mark">
      <span className="brand-mark__orb" aria-hidden="true" />
      <span>{name}</span>
    </div>
  );
}

export function PublicTopNav({
  items,
  labels,
}: {
  items: NavItem[];
  labels: Pick<
    ChromeLabels,
    "brandName" | "primaryNav" | "signIn" | "getStarted" | "locale" | "localeLabel" | "localeEn" | "localeBn"
  >;
}) {
  return (
    <header className="public-nav">
      <BrandMark name={labels.brandName} />
      <nav className="public-nav__links" aria-label={labels.primaryNav}>
        {items.map((item) => (
          <Link key={item.label} href={item.href}>
            {item.label}
          </Link>
        ))}
      </nav>
      <div className="public-nav__actions">
        <LocaleSwitch
          current={labels.locale}
          labels={{ label: labels.localeLabel, en: labels.localeEn, bn: labels.localeBn }}
        />
        <Link className="button button--ghost" href="/auth">
          {labels.signIn}
        </Link>
        <Link className="button button--primary" href="/auth">
          {labels.getStarted}
        </Link>
      </div>
    </header>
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
        <a className="sidebar-link" href="#support">
          {labels.support}
        </a>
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

export function AppTopBar({
  eyebrow,
  title,
  user,
  labels,
}: {
  eyebrow: string;
  title: string;
  user: UserProfile;
  labels: Pick<ChromeLabels, "searchArchive" | "settings">;
}) {
  return (
    <div className="app-topbar">
      <div>
        <p className="eyebrow eyebrow--blue">{eyebrow}</p>
        <h1>{title}</h1>
      </div>
      <div className="app-topbar__tools">
        <button className="icon-button" type="button" aria-label={labels.searchArchive}>
          <Icon className="icon-sm" name="search" />
        </button>
        <button className="icon-button" type="button" aria-label={labels.settings}>
          <Icon className="icon-sm" name="settings" />
        </button>
        <div className="topbar-user">
          <div className="topbar-user__meta">
            <strong>{user.displayName}</strong>
            <span>{user.roles.join(", ")}</span>
          </div>
          <div className="avatar-chip">{user.displayName.slice(0, 2).toUpperCase()}</div>
        </div>
      </div>
    </div>
  );
}

/**
 * The Stitch "Expert Onboarding" stepper rail: the four verification stages as nav rows, with the
 * stage the applicant is actually on highlighted, plus the real current-progress bar. Every value
 * comes from the `VerificationStep` statuses the caller derives from the stored application.
 */
export function StepRail({ steps, labels }: { steps: VerificationStep[]; labels: StepRailLabels }) {
  const total = steps.length;
  const activeIndex = steps.findIndex((step) => step.status === "active");
  const completedCount = steps.filter((step) => step.status === "completed").length;
  // A stage counts as reached once it is complete, or once it is the one in progress.
  const reachedCount = completedCount + (activeIndex === -1 ? 0 : 1);
  const currentStep = activeIndex === -1 ? total : activeIndex + 1;
  const progress = total === 0 ? 0 : Math.round((reachedCount / total) * 100);

  return (
    <aside className="verification-rail">
      <div className="verification-rail__head">
        <p className="eyebrow eyebrow--blue">{labels.eyebrow}</p>
        <h2 className="verification-rail__title">{labels.title}</h2>
      </div>

      <p className="verification-rail__summary">{labels.summary}</p>

      <ol className="verification-steps">
        {steps.map((step) => (
          <li key={step.title} className={`verification-step verification-step--${step.status}`}>
            <span className="verification-step__icon" aria-hidden="true">
              {step.status === "completed" ? <Icon className="icon-xs" name="check" /> : null}
            </span>
            <div>
              <strong>{step.title}</strong>
              <p>{step.description}</p>
            </div>
          </li>
        ))}
      </ol>

      <div className="verification-rail__progress">
        <p className="eyebrow">{labels.currentProgress}</p>
        <div
          aria-label={labels.progressAria}
          aria-valuemax={100}
          aria-valuemin={0}
          aria-valuenow={progress}
          className="verification-progress"
          role="progressbar"
        >
          <span className="verification-progress__fill" style={{ width: `${progress}%` }} />
        </div>
        <p className="verification-rail__progress-meta">
          {labels.progress
            .replace("{current}", String(currentStep))
            .replace("{total}", String(total))
            .replace("{percent}", String(progress))}
        </p>
      </div>
    </aside>
  );
}

export function GradientPanel({
  eyebrow,
  title,
  description,
  children,
}: {
  eyebrow: string;
  title: string;
  description: string;
  children?: ReactNode;
}) {
  return (
    <div className="gradient-panel">
      <p className="eyebrow">{eyebrow}</p>
      <h1>{title}</h1>
      <p className="lead">{description}</p>
      {children}
    </div>
  );
}
