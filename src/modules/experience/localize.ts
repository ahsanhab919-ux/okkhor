import { t, type Locale } from "@/src/modules/experience/i18n";
import type { LandingLabels } from "@/src/modules/experience/ui/consumer/archive-landing-screen";
import type { ConsumerShellLabels } from "@/src/modules/experience/ui/consumer/consumer-shell";
import type { HomeLabels } from "@/src/modules/experience/ui/consumer/home-screen";
import type { WatchTitleLabels } from "@/src/modules/experience/ui/consumer/watch-title-screen";
import type {
  AccountDeviceLabels,
  AccountHistoryLabels,
  AccountMenuLabels,
  AccountNavLabels,
  AccountPlanLabels,
  TierCardView,
} from "@/src/modules/experience/ui/consumer/account/account-labels";
import { MEMBERSHIP_TIERS, type MembershipTier } from "@/src/modules/membership/domain/membership-tiers";
import { MEMBERSHIP_PLANS, type MembershipPlan } from "@/src/modules/membership/domain/membership-plans";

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

/**
 * The public landing copy for a locale. Called by the root entry page at the composition root. The
 * four templated values (`featuredMeta`, `episodeLabel`, `cardMeta`, `fellowFeature1`) are passed
 * verbatim — the island interpolates them, since the values are per-item or per-count.
 */
export function buildLandingLabels(locale: Locale): LandingLabels {
  return {
    badge: t(locale, "marketing.landing.badge"),
    heroTitleLead: t(locale, "marketing.landing.heroTitleLead"),
    heroTitleAccent: t(locale, "marketing.landing.heroTitleAccent"),
    heroLead: t(locale, "marketing.landing.heroLead"),
    exploreLibrary: t(locale, "marketing.landing.exploreLibrary"),
    learnerDashboard: t(locale, "marketing.landing.learnerDashboard"),
    scholarOs: t(locale, "marketing.landing.scholarOs"),
    statEpisodes: t(locale, "marketing.landing.statEpisodes"),
    statScholars: t(locale, "marketing.landing.statScholars"),
    statBilingualPair: t(locale, "marketing.landing.statBilingualPair"),
    statBilingual: t(locale, "marketing.landing.statBilingual"),
    playPreviewAria: t(locale, "marketing.landing.playPreviewAria"),
    featuredMonograph: t(locale, "marketing.landing.featuredMonograph"),
    featuredFallbackTitle: t(locale, "marketing.landing.featuredFallbackTitle"),
    featuredMeta: t(locale, "marketing.landing.featuredMeta"),
    curatedTracks: t(locale, "marketing.landing.curatedTracks"),
    featuredEpisodes: t(locale, "marketing.landing.featuredEpisodes"),
    browseFullArchive: t(locale, "marketing.landing.browseFullArchive"),
    emptyTitle: t(locale, "marketing.landing.emptyTitle"),
    emptyLead: t(locale, "marketing.landing.emptyLead"),
    episodeLabel: t(locale, "marketing.landing.episodeLabel"),
    cardMeta: t(locale, "marketing.landing.cardMeta"),
    tagFallback: t(locale, "marketing.landing.tagFallback"),
    ecosystemEyebrow: t(locale, "marketing.landing.ecosystemEyebrow"),
    ecosystemTitle: t(locale, "marketing.landing.ecosystemTitle"),
    ecosystemLead: t(locale, "marketing.landing.ecosystemLead"),
    pullQuoteAttribution: t(locale, "marketing.landing.pullQuoteAttribution"),
    meetScholars: t(locale, "marketing.landing.meetScholars"),
    joinScholar: t(locale, "marketing.landing.joinScholar"),
    applyToTeach: t(locale, "marketing.landing.applyToTeach"),
    learnerAccess: t(locale, "marketing.landing.learnerAccess"),
    openArchive: t(locale, "marketing.landing.openArchive"),
    priceFree: t(locale, "marketing.landing.priceFree"),
    perForever: t(locale, "marketing.landing.perForever"),
    freeFeature1: t(locale, "marketing.landing.freeFeature1"),
    freeFeature2: t(locale, "marketing.landing.freeFeature2"),
    freeFeature3: t(locale, "marketing.landing.freeFeature3"),
    startYourArchive: t(locale, "marketing.landing.startYourArchive"),
    scholarPro: t(locale, "marketing.landing.scholarPro"),
    researchFellow: t(locale, "marketing.landing.researchFellow"),
    pricePro: t(locale, "marketing.landing.pricePro"),
    perMonth: t(locale, "marketing.landing.perMonth"),
    fellowFeature1: t(locale, "marketing.landing.fellowFeature1"),
    fellowFeature2: t(locale, "marketing.landing.fellowFeature2"),
    fellowFeature3: t(locale, "marketing.landing.fellowFeature3"),
    startYourJourney: t(locale, "marketing.landing.startYourJourney"),
    partnershipsTitle: t(locale, "marketing.landing.partnershipsTitle"),
    partnershipsLead: t(locale, "marketing.landing.partnershipsLead"),
    talkToStrategist: t(locale, "marketing.landing.talkToStrategist"),
    browseCatalog: t(locale, "marketing.landing.browseCatalog"),
    footerTagline: t(locale, "marketing.landing.footerTagline"),
    footerWatch: t(locale, "marketing.landing.footerWatch"),
    footerScholars: t(locale, "marketing.landing.footerScholars"),
    footerCommunity: t(locale, "marketing.landing.footerCommunity"),
    footerAppearance: t(locale, "marketing.landing.footerAppearance"),
    institutionalDesk: t(locale, "marketing.landing.institutionalDesk"),
    closeDeskAria: t(locale, "marketing.landing.closeDeskAria"),
    deskLead: t(locale, "marketing.landing.deskLead"),
    deskPlaceholder: t(locale, "marketing.landing.deskPlaceholder"),
    requestBriefing: t(locale, "marketing.landing.requestBriefing"),
    sending: t(locale, "marketing.landing.sending"),
    briefingReceived: t(locale, "marketing.landing.briefingReceived"),
    briefingFailed: t(locale, "marketing.landing.briefingFailed"),
    numberLocale: locale === "bn" ? "bn-BD" : "en-US",
  };
}

/**
 * The signed-in learner desk copy for a locale. Called by the home page at the composition root.
 * Three values stay templated — `welcome`, `going`, `threadMeta` — because they carry a per-viewer
 * name or a per-item count the island interpolates.
 */
export function buildHomeLabels(locale: Locale): HomeLabels {
  return {
    deskEyebrow: t(locale, "marketing.desk.eyebrow"),
    welcome: t(locale, "marketing.desk.welcome"),
    deskLead: t(locale, "marketing.desk.lead"),
    exploreWatch: t(locale, "marketing.desk.exploreWatch"),
    scholarsDirectory: t(locale, "marketing.desk.scholarsDirectory"),
    openScholarOs: t(locale, "marketing.desk.openScholarOs"),
    adminConsole: t(locale, "marketing.desk.adminConsole"),
    statSaved: t(locale, "marketing.desk.statSaved"),
    statArchive: t(locale, "marketing.desk.statArchive"),
    statSessions: t(locale, "marketing.desk.statSessions"),
    continueReading: t(locale, "marketing.desk.continueReading"),
    viewAllSaved: t(locale, "marketing.desk.viewAllSaved"),
    latestTitle: t(locale, "marketing.desk.latestTitle"),
    fullCatalog: t(locale, "marketing.desk.fullCatalog"),
    latestEmpty: t(locale, "marketing.desk.latestEmpty"),
    sessionsTitle: t(locale, "marketing.desk.sessionsTitle"),
    sessionsAll: t(locale, "marketing.desk.sessionsAll"),
    sessionsEmpty: t(locale, "marketing.desk.sessionsEmpty"),
    going: t(locale, "marketing.desk.going"),
    threadsTitle: t(locale, "marketing.desk.threadsTitle"),
    threadsHub: t(locale, "marketing.desk.threadsHub"),
    threadsEmpty: t(locale, "marketing.desk.threadsEmpty"),
    threadMeta: t(locale, "marketing.desk.threadMeta"),
  };
}

/**
 * The Watch title-page copy for a locale. Called by the title route at the composition root.
 * `publishedByline` stays templated — its `{author}`/`{date}` are per-item and the island fills them.
 */
export function buildWatchTitleLabels(locale: Locale): WatchTitleLabels {
  return {
    backToWatch: t(locale, "content.title.backToWatch"),
    toastSignInToSave: t(locale, "content.title.toastSignInToSave"),
    toastSaved: t(locale, "content.title.toastSaved"),
    toastRemoved: t(locale, "content.title.toastRemoved"),
    toastSaveFailed: t(locale, "content.title.toastSaveFailed"),
    toastNoteSaved: t(locale, "content.title.toastNoteSaved"),
    toastNoteDeleted: t(locale, "content.title.toastNoteDeleted"),
    toastExportedNotes: t(locale, "content.title.toastExportedNotes"),
    toastBibtex: t(locale, "content.title.toastBibtex"),
    toastMonograph: t(locale, "content.title.toastMonograph"),
    toastCitationCopied: t(locale, "content.title.toastCitationCopied"),
    lockedTitle: t(locale, "content.title.lockedTitle"),
    upgradeToWatch: t(locale, "content.title.upgradeToWatch"),
    signInToWatch: t(locale, "content.title.signInToWatch"),
    badgeFree: t(locale, "content.title.badgeFree"),
    badgeMembers: t(locale, "content.title.badgeMembers"),
    publishedByline: t(locale, "content.title.publishedByline"),
    savedInLibrary: t(locale, "content.title.savedInLibrary"),
    save: t(locale, "content.title.save"),
    detailsAria: t(locale, "content.title.detailsAria"),
    tabOverview: t(locale, "content.title.tabOverview"),
    tabNotes: t(locale, "content.title.tabNotes"),
    tabPaper: t(locale, "content.title.tabPaper"),
    synopsis: t(locale, "content.title.synopsis"),
    sourcePaper: t(locale, "content.title.sourcePaper"),
    openOriginalPaper: t(locale, "content.title.openOriginalPaper"),
    paperLinkPending: t(locale, "content.title.paperLinkPending"),
    studyNotes: t(locale, "content.title.studyNotes"),
    exportMd: t(locale, "content.title.exportMd"),
    addNoteAria: t(locale, "content.title.addNoteAria"),
    notePlaceholder: t(locale, "content.title.notePlaceholder"),
    addNote: t(locale, "content.title.addNote"),
    notesEmpty: t(locale, "content.title.notesEmpty"),
    deleteNoteAria: t(locale, "content.title.deleteNoteAria"),
    englishAbstract: t(locale, "content.title.englishAbstract"),
    citeAndExport: t(locale, "content.title.citeAndExport"),
    exportBibtex: t(locale, "content.title.exportBibtex"),
    exportHtml: t(locale, "content.title.exportHtml"),
    copyCite: t(locale, "content.title.copyCite"),
    moreLikeThis: t(locale, "content.title.moreLikeThis"),
  };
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

/**
 * The consumer shell nav copy for a locale. Called by the shell server wrapper so the header nav is
 * resolved in the active locale rather than the shell's built-in English defaults
 * (`frontend-audit` F12, alongside F5).
 */
export function buildShellLabels(locale: Locale): ConsumerShellLabels {
  return {
    home: t(locale, "nav.home"),
    watch: t(locale, "nav.watch"),
    scholars: t(locale, "nav.scholars"),
    community: t(locale, "nav.community"),
    sessions: t(locale, "nav.sessions"),
    library: t(locale, "nav.library"),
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

/** The billing terms in display order. */
const PLAN_TERMS = ["monthly", "quarterly", "annual"] as const;

function formatBdt(amountMinor: number): string {
  return `৳${(amountMinor / 100).toLocaleString("en-BD")}`;
}

/** The `/account/plan` copy for a locale. Called by the plan page at the composition root. */
export function buildAccountPlanLabels(locale: Locale): AccountPlanLabels {
  return {
    currentTier: t(locale, "account.plan.currentTier"),
    none: t(locale, "account.plan.none"),
    renewsOn: t(locale, "account.plan.renewsOn"),
    usage: t(locale, "account.plan.usage"),
    usageDevices: t(locale, "account.plan.usage.devices"),
    usageStreams: t(locale, "account.plan.usage.streams"),
    limitDevices: t(locale, "account.plan.limit.devices"),
    limitStreams: t(locale, "account.plan.limit.streams"),
    limitDownloads: t(locale, "account.plan.limit.downloads"),
    limitQuality: t(locale, "account.plan.limit.quality"),
    limitDeviceTypes: t(locale, "account.plan.limit.deviceTypes"),
    compare: t(locale, "account.plan.compare"),
    subscribe: t(locale, "account.plan.subscribe"),
    starting: t(locale, "account.plan.starting"),
    checkoutFailed: t(locale, "account.plan.checkoutFailed"),
    unreachable: t(locale, "account.plan.unreachable"),
    tierNames: {
      mobile: t(locale, "account.plan.tier.mobile"),
      standard: t(locale, "account.plan.tier.standard"),
      premium: t(locale, "account.plan.tier.premium"),
    },
    termNames: {
      monthly: t(locale, "account.plan.term.monthly"),
      quarterly: t(locale, "account.plan.term.quarterly"),
      annual: t(locale, "account.plan.term.annual"),
    },
    deviceTypeNames: {
      phone: t(locale, "account.devices.type.phone"),
      tablet: t(locale, "account.devices.type.tablet"),
      computer: t(locale, "account.devices.type.computer"),
      tv: t(locale, "account.devices.type.tv"),
      other: t(locale, "account.devices.type.other"),
    },
  };
}

/**
 * The three tier comparison cards, fully resolved for the client: policy numbers, device-type names,
 * and per-term prices as display strings (§4.1, §4.6). `locale` localizes; `currentTier` marks the
 * member's own card.
 */
export function buildTierCards(locale: Locale, currentTier?: MembershipTier): TierCardView[] {
  const labels = buildAccountPlanLabels(locale);

  return (["mobile", "standard", "premium"] as const).map((tier) => {
    const policy = MEMBERSHIP_TIERS[tier];

    return {
      tier,
      name: labels.tierNames[tier],
      isCurrent: tier === currentTier,
      maxSignedInDevices: policy.maxSignedInDevices,
      maxConcurrentStreams: policy.maxConcurrentStreams,
      maxDownloads: policy.maxDownloads,
      maxVideoHeight: policy.maxVideoHeight,
      allowedDeviceTypes: policy.allowedDeviceTypes.map((type) => labels.deviceTypeNames[type]),
      plans: MEMBERSHIP_PLANS.filter((plan: MembershipPlan) => plan.tier === tier)
        .sort((a, b) => PLAN_TERMS.indexOf(a.term) - PLAN_TERMS.indexOf(b.term))
        .map((plan) => ({
          code: plan.code,
          term: labels.termNames[plan.term],
          price: formatBdt(plan.amountMinor),
        })),
    };
  });
}

/** The `/account/devices` copy for a locale. Called by the devices page at the composition root. */
export function buildAccountDeviceLabels(locale: Locale): AccountDeviceLabels {
  return {
    title: t(locale, "account.devices.title"),
    lead: t(locale, "account.devices.lead"),
    thisDevice: t(locale, "account.devices.thisDevice"),
    firstSeen: t(locale, "account.devices.firstSeen"),
    lastSeen: t(locale, "account.devices.lastSeenShort"),
    maskedIp: t(locale, "account.devices.maskedIp"),
    rename: t(locale, "account.devices.rename"),
    renamePlaceholder: t(locale, "account.devices.renamePlaceholder"),
    save: t(locale, "account.devices.save"),
    cancel: t(locale, "account.devices.cancel"),
    renamed: t(locale, "account.devices.renamed"),
    renameFailed: t(locale, "account.devices.renameFailed"),
    signOut: t(locale, "account.devices.signOut"),
    signOutAll: t(locale, "account.devices.signOutAll"),
    signOutAllHint: t(locale, "account.devices.signOutAllHint"),
    signedOut: t(locale, "account.devices.signedOut"),
    signOutFailed: t(locale, "account.devices.signOutFailed"),
    allSignedOut: t(locale, "account.devices.allSignedOut"),
    gone: t(locale, "account.devices.gone"),
    typeNames: {
      phone: t(locale, "account.devices.type.phone"),
      tablet: t(locale, "account.devices.type.tablet"),
      computer: t(locale, "account.devices.type.computer"),
      tv: t(locale, "account.devices.type.tv"),
      other: t(locale, "account.devices.type.other"),
    },
  };
}

/** The login-history copy for a locale. Called by the devices page at the composition root. */
export function buildAccountHistoryLabels(locale: Locale): AccountHistoryLabels {
  return {
    title: t(locale, "account.history.title"),
    empty: t(locale, "account.history.empty"),
    unknownDevice: t(locale, "account.history.unknownDevice"),
    outcomes: {
      active: t(locale, "account.history.outcome.active"),
      signed_out: t(locale, "account.history.outcome.signed_out"),
      revoked: t(locale, "account.history.outcome.revoked"),
      expired: t(locale, "account.history.outcome.expired"),
    },
  };
}
