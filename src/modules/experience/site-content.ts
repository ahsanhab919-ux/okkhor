import type { Locale, MessageKey } from "@/src/modules/experience/i18n";

/**
 * The shared, non-domain presentation copy for the chrome and the public landing surfaces. Every
 * user-visible string is a **catalog key**, never an English literal, so it can be resolved in the
 * active locale (`bangla-localization-slice.md` §3, §8). The resolution helpers live in
 * `experience/localize.ts` (server-only), because this module is imported by client islands and must
 * never pull the catalog into the client bundle (`ADR-002`, §8).
 */
export type NavItem = {
  label: string;
  href: string;
};

/** A nav entry before localization: a catalog key plus its destination. */
export type NavItemKey = {
  labelKey: MessageKey;
  href: string;
};

export type ArchiveCard = {
  title: string;
  description: string;
  episode: string;
  accent: string;
};

/** An archive card before localization: catalog keys for the copy, plus the non-copy presentation. */
export type ArchiveCardKey = {
  titleKey: MessageKey;
  descriptionKey: MessageKey;
  episode: string;
  accent: string;
};

export type VerificationStep = {
  title: string;
  description: string;
  status: "completed" | "active" | "upcoming";
};

export type VerificationStepKey = {
  titleKey: MessageKey;
  descriptionKey: MessageKey;
  status: "completed" | "active" | "upcoming";
};

export const PUBLIC_NAV_ITEMS: NavItemKey[] = [
  { labelKey: "nav.allEpisodes", href: "/" },
  { labelKey: "nav.research", href: "/content" },
  { labelKey: "nav.learningPath", href: "/learning" },
  { labelKey: "nav.topics", href: "/topics" },
  { labelKey: "nav.search", href: "/search" },
  { labelKey: "nav.scholars", href: "/scholar-verify" },
  { labelKey: "nav.community", href: "/community" },
  { labelKey: "nav.sessions", href: "/sessions" },
  { labelKey: "nav.library", href: "/library" },
  { labelKey: "nav.notifications", href: "/notifications" },
  { labelKey: "nav.profile", href: "/profile" },
];

export const ARCHIVE_CARDS: ArchiveCardKey[] = [
  {
    titleKey: "home.archive.quantum.title",
    descriptionKey: "home.archive.quantum.description",
    episode: "EP 01",
    accent: "linear-gradient(135deg, #13203f 0%, #294a8c 55%, #5ca3ff 100%)",
  },
  {
    titleKey: "home.archive.agi.title",
    descriptionKey: "home.archive.agi.description",
    episode: "EP 08",
    accent: "linear-gradient(135deg, #1b1831 0%, #3b2f7a 55%, #6ca6ff 100%)",
  },
  {
    titleKey: "home.archive.neuro.title",
    descriptionKey: "home.archive.neuro.description",
    episode: "EP 12",
    accent: "linear-gradient(135deg, #132a29 0%, #1e5d63 55%, #8be8ff 100%)",
  },
  {
    titleKey: "home.archive.synbio.title",
    descriptionKey: "home.archive.synbio.description",
    episode: "EP 04",
    accent: "linear-gradient(135deg, #23192d 0%, #4d3a79 55%, #7bc4ff 100%)",
  },
];

export const VERIFICATION_STEPS: VerificationStepKey[] = [
  { titleKey: "verification.step.identity.title", descriptionKey: "verification.step.identity.description", status: "completed" },
  { titleKey: "verification.step.credentials.title", descriptionKey: "verification.step.credentials.description", status: "active" },
  { titleKey: "verification.step.specialization.title", descriptionKey: "verification.step.specialization.description", status: "upcoming" },
  { titleKey: "verification.step.verification.title", descriptionKey: "verification.step.verification.description", status: "upcoming" },
];

export const TRUST_HIGHLIGHT_KEYS: MessageKey[] = [
  "home.trust.otp",
  "home.trust.history",
  "home.trust.logout",
];

/**
 * The localized copy the shared chrome needs, resolved once per request at the composition root and
 * passed to the (client) shell as plain strings so the catalog never enters the client bundle.
 */
export type ChromeLabels = {
  brandName: string;
  primaryNav: string;
  signIn: string;
  getStarted: string;
  navigate: string;
  workspace: string;
  startResearch: string;
  feedback: string;
  settings: string;
  support: string;
  quickLogout: string;
  searchArchive: string;
  unreadNotifications: string;
  restoringEyebrow: string;
  restoringTitle: string;
  restoringLead: string;
  loadingBanner: string;
  loadingWait: string;
  unavailableTitle: string;
  redirecting: string;
  restoreFailed: string;
  signedInAs: string;
  protectedWorkspace: string;
  logout: string;
  signingOut: string;
  /** The active locale plus the copy for the locale switch (`experience/ui/locale-switch.tsx`). */
  locale: Locale;
  localeLabel: string;
  localeEn: string;
  localeBn: string;
};

/** The localized copy the `StepRail` needs. */
export type StepRailLabels = {
  eyebrow: string;
  title: string;
  summary: string;
  currentProgress: string;
  progressAria: string;
  progress: string;
};
