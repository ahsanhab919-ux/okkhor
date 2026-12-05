import { t, type Locale } from "@/src/modules/experience/i18n";
import type {
  AccountMenuLabels,
  AccountNavLabels,
} from "@/src/modules/experience/ui/consumer/account/account-labels";

import {
  ARCHIVE_CARDS,
  PUBLIC_NAV_ITEMS,
  TRUST_HIGHLIGHT_KEYS,
  VERIFICATION_STEPS,
  type ArchiveCard,
  type ArchiveCardKey,
  type ChromeLabels,
  type NavItem,
  type NavItemKey,
  type StepRailLabels,
  type VerificationStep,
  type VerificationStepKey,
} from "./site-content";

/**
 * Server-only localization helpers. The catalog must stay out of the client bundle (`ADR-002`,
 * `bangla-localization-slice.md` §8), so `t()` is called here — in the `experience` module and the
 * `app/**` composition root — and the resulting plain strings are passed to components (including
 * client islands) as props.
 */

/** Resolves the shared chrome copy for a locale. Called by layouts at the composition root. */
export function buildChromeLabels(locale: Locale): ChromeLabels {
  return {
    brandName: t(locale, "brand.name"),
    primaryNav: t(locale, "chrome.primaryNav"),
    signIn: t(locale, "chrome.signIn"),
    getStarted: t(locale, "chrome.getStarted"),
    navigate: t(locale, "chrome.navigate"),
    workspace: t(locale, "chrome.workspace"),
    startResearch: t(locale, "chrome.startResearch"),
    feedback: t(locale, "chrome.feedback"),
    settings: t(locale, "chrome.settings"),
    support: t(locale, "chrome.support"),
    quickLogout: t(locale, "chrome.quickLogout"),
    searchArchive: t(locale, "chrome.searchArchive"),
    unreadNotifications: t(locale, "chrome.unreadNotifications"),
    restoringEyebrow: t(locale, "shell.restoringEyebrow"),
    restoringTitle: t(locale, "shell.restoringTitle"),
    restoringLead: t(locale, "shell.restoringLead"),
    loadingBanner: t(locale, "shell.loadingBanner"),
    loadingWait: t(locale, "shell.loadingWait"),
    unavailableTitle: t(locale, "shell.unavailableTitle"),
    redirecting: t(locale, "shell.redirecting"),
    restoreFailed: t(locale, "shell.restoreFailed"),
    signedInAs: t(locale, "shell.signedInAs"),
    protectedWorkspace: t(locale, "shell.protectedWorkspace"),
    logout: t(locale, "shell.logout"),
    signingOut: t(locale, "shell.signingOut"),
    locale,
    localeLabel: t(locale, "chrome.localeLabel"),
    localeEn: t(locale, "chrome.localeEn"),
    localeBn: t(locale, "chrome.localeBn"),
  };
}

export function localizeNavItems(items: NavItemKey[], locale: Locale): NavItem[] {
  return items.map((item) => ({ label: t(locale, item.labelKey), href: item.href }));
}

/** The shared public/workspace nav for a locale. */
export function publicNavItems(locale: Locale): NavItem[] {
  return localizeNavItems(PUBLIC_NAV_ITEMS, locale);
}

function localizeArchiveCard(card: ArchiveCardKey, locale: Locale): ArchiveCard {
  return {
    title: t(locale, card.titleKey),
    description: t(locale, card.descriptionKey),
    episode: card.episode,
    accent: card.accent,
  };
}

export function localizeArchiveCards(locale: Locale): ArchiveCard[] {
  return ARCHIVE_CARDS.map((card) => localizeArchiveCard(card, locale));
}

function localizeVerificationStep(step: VerificationStepKey, locale: Locale): VerificationStep {
  return {
    title: t(locale, step.titleKey),
    description: t(locale, step.descriptionKey),
    status: step.status,
  };
}

export function localizeVerificationSteps(locale: Locale): VerificationStep[] {
  return VERIFICATION_STEPS.map((step) => localizeVerificationStep(step, locale));
}

export function localizeTrustHighlights(locale: Locale): string[] {
  return TRUST_HIGHLIGHT_KEYS.map((key) => t(locale, key));
}

/** Resolves the `StepRail` copy for a locale. */
export function buildStepRailLabels(locale: Locale): StepRailLabels {
  return {
    eyebrow: t(locale, "stepRail.eyebrow"),
    title: t(locale, "stepRail.title"),
    summary: t(locale, "stepRail.summary"),
    currentProgress: t(locale, "stepRail.currentProgress"),
    progressAria: t(locale, "stepRail.progressAria"),
    progress: t(locale, "stepRail.progress"),
  };
}

/** The Hub sub-nav copy for a locale. Called by the account layout at the composition root. */
export function buildAccountNavLabels(locale: Locale): AccountNavLabels {
  return {
    ariaLabel: t(locale, "account.nav.ariaLabel"),
    profile: t(locale, "account.nav.profile"),
    plan: t(locale, "account.nav.plan"),
    devices: t(locale, "account.nav.devices"),
    security: t(locale, "account.nav.security"),
    notifications: t(locale, "account.nav.notifications"),
    preferences: t(locale, "account.nav.preferences"),
  };
}

/** The shell account-menu copy for a locale. Called by the shell server wrapper. */
export function buildAccountMenuLabels(locale: Locale): AccountMenuLabels {
  return {
    ariaLabel: t(locale, "account.menu.ariaLabel"),
    profile: t(locale, "account.menu.profile"),
    plan: t(locale, "account.menu.plan"),
    devices: t(locale, "account.menu.devices"),
    security: t(locale, "account.menu.security"),
    notifications: t(locale, "account.menu.notifications"),
    preferences: t(locale, "account.menu.preferences"),
    signOut: t(locale, "account.menu.signOut"),
    signingOut: t(locale, "account.menu.signingOut"),
  };
}
