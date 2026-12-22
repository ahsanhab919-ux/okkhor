import { t, type Locale } from "@/src/modules/experience/i18n";
import type { LandingLabels } from "@/src/modules/experience/ui/consumer/archive-landing-screen";
import type { ConsumerShellLabels } from "@/src/modules/experience/ui/consumer/consumer-shell";
import type { QuickDestinationLabels } from "@/src/modules/experience/ui/consumer/global-search-overlay";
import type { HomeLabels } from "@/src/modules/experience/ui/consumer/home-screen";
import type { SignedOutLabels } from "@/src/modules/experience/ui/consumer/signed-out-screen";
import type { WatchTitleLabels } from "@/src/modules/experience/ui/consumer/watch-title-screen";
import type {
  AccountCancelBannerLabels,
  AccountDeviceLabels,
  AccountHistoryLabels,
  AccountMembershipHistoryRow,
  AccountMembershipLabels,
  AccountMembershipView,
  AccountMenuLabels,
  AccountOverviewLabels,
  AccountOverviewView,
  AccountPlanLabels,
  AccountWelcomeLabels,
  AccountWelcomeView,
  TierCardView,
} from "@/src/modules/experience/ui/consumer/account/account-labels";
import {
  MEMBERSHIP_TIERS,
  resolveTierPolicy,
  type MembershipTier,
  type MembershipTierPolicy,
} from "@/src/modules/membership/domain/membership-tiers";
import {
  MEMBERSHIP_PLANS,
  resolvePlanByCode,
  type MembershipPlan,
} from "@/src/modules/membership/domain/membership-plans";
import type {
  MembershipPayment,
  MembershipPaymentStatus,
  MembershipState,
} from "@/src/modules/membership/domain/membership-types";
import type { SignupPlanOption } from "@/src/modules/identity/ui/credential-auth-panel";
import type { OnboardingLabels } from "@/src/modules/experience/ui/consumer/onboarding/onboarding-labels";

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
 * three templated values (`featuredMeta`, `episodeLabel`, `cardMeta`) are passed verbatim — the
 * island interpolates them, since the values are per-item.
 */
export function buildLandingLabels(locale: Locale): LandingLabels {
  return {
    badge: t(locale, "marketing.landing.badge"),
    heroTitleLead: t(locale, "marketing.landing.heroTitleLead"),
    heroTitleAccent: t(locale, "marketing.landing.heroTitleAccent"),
    heroPriceAnchor: t(locale, "marketing.landing.heroPriceAnchor"),
    heroPrompt: t(locale, "marketing.landing.heroPrompt"),
    heroEmailPlaceholder: t(locale, "marketing.landing.heroEmailPlaceholder"),
    heroGetStarted: t(locale, "marketing.landing.heroGetStarted"),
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
    trendingTitle: t(locale, "marketing.landing.trendingTitle"),
    previewDialogAria: t(locale, "marketing.landing.previewDialogAria"),
    previewWatch: t(locale, "marketing.landing.previewWatch"),
    previewReadPaper: t(locale, "marketing.landing.previewReadPaper"),
    previewCloseAria: t(locale, "marketing.landing.previewCloseAria"),
    previewPrevAria: t(locale, "marketing.landing.previewPrevAria"),
    previewNextAria: t(locale, "marketing.landing.previewNextAria"),
    ctaBandTitle: t(locale, "marketing.landing.ctaBandTitle"),
    featuredEpisodes: t(locale, "marketing.landing.featuredEpisodes"),
    browseFullArchive: t(locale, "marketing.landing.browseFullArchive"),
    emptyTitle: t(locale, "marketing.landing.emptyTitle"),
    emptyLead: t(locale, "marketing.landing.emptyLead"),
    episodeLabel: t(locale, "marketing.landing.episodeLabel"),
    cardMeta: t(locale, "marketing.landing.cardMeta"),
    tagFallback: t(locale, "marketing.landing.tagFallback"),
    badgeFree: t(locale, "content.title.badgeFree"),
    badgeMembers: t(locale, "content.title.badgeMembers"),
    ecosystemEyebrow: t(locale, "marketing.landing.ecosystemEyebrow"),
    ecosystemTitle: t(locale, "marketing.landing.ecosystemTitle"),
    ecosystemLead: t(locale, "marketing.landing.ecosystemLead"),
    pullQuoteAttribution: t(locale, "marketing.landing.pullQuoteAttribution"),
    meetScholars: t(locale, "marketing.landing.meetScholars"),
    joinScholar: t(locale, "marketing.landing.joinScholar"),
    applyToTeach: t(locale, "marketing.landing.applyToTeach"),
    partnershipsTitle: t(locale, "marketing.landing.partnershipsTitle"),
    partnershipsLead: t(locale, "marketing.landing.partnershipsLead"),
    talkToStrategist: t(locale, "marketing.landing.talkToStrategist"),
    browseCatalog: t(locale, "marketing.landing.browseCatalog"),
    reasonsTitle: t(locale, "marketing.landing.reasonsTitle"),
    reason1Title: t(locale, "marketing.landing.reason1Title"),
    reason1Body: t(locale, "marketing.landing.reason1Body"),
    reason2Title: t(locale, "marketing.landing.reason2Title"),
    reason2Body: t(locale, "marketing.landing.reason2Body"),
    reason3Title: t(locale, "marketing.landing.reason3Title"),
    reason3Body: t(locale, "marketing.landing.reason3Body"),
    reason4Title: t(locale, "marketing.landing.reason4Title"),
    reason4Body: t(locale, "marketing.landing.reason4Body"),
    faqTitle: t(locale, "marketing.landing.faqTitle"),
    faq1Question: t(locale, "marketing.landing.faq1Question"),
    faq1Answer: t(locale, "marketing.landing.faq1Answer"),
    faq2Question: t(locale, "marketing.landing.faq2Question"),
    faq2Answer: t(locale, "marketing.landing.faq2Answer"),
    faq3Question: t(locale, "marketing.landing.faq3Question"),
    faq3Answer: t(locale, "marketing.landing.faq3Answer"),
    faq4Question: t(locale, "marketing.landing.faq4Question"),
    faq4Answer: t(locale, "marketing.landing.faq4Answer"),
    footerTagline: t(locale, "marketing.landing.footerTagline"),
    footerWatch: t(locale, "marketing.landing.footerWatch"),
    footerScholars: t(locale, "marketing.landing.footerScholars"),
    footerCommunity: t(locale, "marketing.landing.footerCommunity"),
    footerAppearance: t(locale, "marketing.landing.footerAppearance"),
    footerPrivacy: t(locale, "marketing.landing.footerPrivacy"),
    footerTerms: t(locale, "marketing.landing.footerTerms"),
    footerRefund: t(locale, "marketing.landing.footerRefund"),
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
    continueWatching: t(locale, "marketing.desk.continueWatching"),
    continueWatchingAll: t(locale, "marketing.desk.continueWatchingAll"),
    becauseYouWatched: t(locale, "marketing.desk.becauseYouWatched"),
    resume: t(locale, "marketing.desk.resume"),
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

/**
 * The hub-wide cancellation banner copy for a locale. Reuses the Membership tab's own strings, so a
 * member reads the same sentence wherever the pending cancellation is surfaced (`ADR-002`).
 */
export function buildAccountCancelBannerLabels(locale: Locale): AccountCancelBannerLabels {
  return {
    message: t(locale, "account.membership.cancelledUntil"),
    resume: t(locale, "account.membership.resume"),
    resumeFailed: t(locale, "account.membership.cancelFailed"),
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
    quickDestinations: Object.fromEntries(
      (["watch", "scholars", "home", "community", "sessions", "library"] as const).map((key) => [
        key,
        {
          label: t(locale, `search.quick.${key}.label`),
          hint: t(locale, `search.quick.${key}.hint`),
        },
      ]),
    ) as QuickDestinationLabels,
  };
}

/** The shell account-menu copy for a locale. Called by the shell server wrapper. */
export function buildAccountMenuLabels(locale: Locale): AccountMenuLabels {
  return {
    ariaLabel: t(locale, "account.menu.ariaLabel"),
    overview: t(locale, "account.menu.overview"),
    profile: t(locale, "account.menu.profile"),
    plan: t(locale, "account.menu.plan"),
    membership: t(locale, "account.menu.membership"),
    devices: t(locale, "account.menu.devices"),
    security: t(locale, "account.menu.security"),
    notifications: t(locale, "account.menu.notifications"),
    preferences: t(locale, "account.menu.preferences"),
    signOut: t(locale, "account.menu.signOut"),
    signingOut: t(locale, "account.menu.signingOut"),
    signOutFailed: t(locale, "account.menu.signOutFailed"),
    retrySignOut: t(locale, "account.menu.retrySignOut"),
  };
}

/** The post-sign-out farewell copy for a locale. Called by the `/signed-out` page. */
export function buildSignedOutLabels(locale: Locale): SignedOutLabels {
  return {
    title: t(locale, "account.signedOut.title"),
    lead: t(locale, "account.signedOut.lead"),
    reassure: t(locale, "account.signedOut.reassure"),
    redirect: t(locale, "account.signedOut.redirect"),
    goNow: t(locale, "account.signedOut.goNow"),
    signIn: t(locale, "account.signedOut.signIn"),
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
    subscribeAria: t(locale, "account.plan.subscribeAria"),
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
    reassureTitle: t(locale, "account.plan.reassure.title"),
    reassureCancel: t(locale, "account.plan.reassure.cancel"),
    reassureDevices: t(locale, "account.plan.reassure.devices"),
    reassureSwitch: t(locale, "account.plan.reassure.switch"),
    choosePlan: t(locale, "account.plan.reassure.cta"),
    continueFree: t(locale, "account.plan.continueFree"),
    termAria: t(locale, "account.plan.termAria"),
    mostPopular: t(locale, "account.plan.mostPopular"),
    priceTemplate: t(locale, "account.plan.pricePerTerm"),
    methodTitle: t(locale, "account.plan.method.title"),
    methodLead: t(locale, "account.plan.method.lead"),
    methodAria: t(locale, "account.plan.method.aria"),
    methodPlanLabel: t(locale, "account.plan.method.selected"),
    methodTotal: t(locale, "account.plan.method.total"),
    methodContinue: t(locale, "account.plan.method.continue"),
    checkoutStep: t(locale, "account.plan.checkoutStep"),
    checkoutTitle: t(locale, "account.plan.checkoutTitle"),
    checkoutLead: t(locale, "account.plan.checkoutLead"),
    consent: t(locale, "account.plan.consent"),
    consentRequired: t(locale, "account.plan.consentRequired"),
    checkoutCta: t(locale, "account.plan.checkoutCta"),
    methodCancel: t(locale, "account.plan.method.cancel"),
    returnedFailed: t(locale, "account.plan.returned.failed"),
    returnedCancelled: t(locale, "account.plan.returned.cancelled"),
    returnedDismiss: t(locale, "account.plan.returned.dismiss"),
    methodNames: {
      bkash: t(locale, "account.plan.method.name.bkash"),
      stripe: t(locale, "account.plan.method.name.stripe"),
    },
    methodHints: {
      bkash: t(locale, "account.plan.method.hint.bkash"),
      stripe: t(locale, "account.plan.method.hint.stripe"),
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
 * The device-type names a plan advertises. `other` is the fail-open bucket for a device the
 * classifier cannot name (`membership-tiers.ts`) — never a purchasable benefit — so it is dropped
 * from every plan row rather than shown to a customer as "Unknown device".
 */
function planDeviceTypeNames(
  allowed: MembershipTierPolicy["allowedDeviceTypes"],
  names: AccountPlanLabels["deviceTypeNames"],
): string[] {
  return allowed.filter((type) => type !== "other").map((type) => names[type]);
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
      allowedDeviceTypes: planDeviceTypeNames(policy.allowedDeviceTypes, labels.deviceTypeNames),
      plans: MEMBERSHIP_PLANS.filter((plan: MembershipPlan) => plan.tier === tier)
        .sort((a, b) => PLAN_TERMS.indexOf(a.term) - PLAN_TERMS.indexOf(b.term))
        .map((plan) => ({
          code: plan.code,
          term: plan.term,
          price: formatBdt(plan.amountMinor),
        })),
    };
  });
}

/**
 * Resolves each offered signup term using the same prices and limits as the billing grid.
 */
export function buildSignupPlans(locale: Locale): SignupPlanOption[] {
  const labels = buildAccountPlanLabels(locale);

  return buildTierCards(locale).flatMap((card) => {
    const rows = [
      { label: labels.limitDevices, value: String(card.maxSignedInDevices) },
      { label: labels.limitStreams, value: String(card.maxConcurrentStreams) },
      { label: labels.limitDownloads, value: String(card.maxDownloads) },
      { label: labels.limitQuality, value: `${card.maxVideoHeight}p` },
      { label: labels.limitDeviceTypes, value: card.allowedDeviceTypes.join(", ") },
    ];

    return card.plans.map((plan) => ({
      tier: card.tier,
      name: card.name,
      code: plan.code,
      term: plan.term,
      price: labels.priceTemplate
        .replace("{price}", plan.price)
        .replace("{term}", labels.termNames[plan.term]),
      rows,
    }));
  });
}

/** The `/account/welcome` copy for a locale. Called by the confirmation page at the composition root. */
export function buildAccountWelcomeLabels(locale: Locale): AccountWelcomeLabels {
  return {
    eyebrow: t(locale, "account.welcome.eyebrow"),
    title: t(locale, "account.welcome.title"),
    lead: t(locale, "account.welcome.lead"),
    receiptTitle: t(locale, "account.welcome.receipt.title"),
    receiptPlan: t(locale, "account.welcome.receipt.plan"),
    receiptAmount: t(locale, "account.welcome.receipt.amount"),
    receiptMethod: t(locale, "account.welcome.receipt.method"),
    receiptTransaction: t(locale, "account.welcome.receipt.transaction"),
    receiptDate: t(locale, "account.welcome.receipt.date"),
    receiptStatus: t(locale, "account.welcome.receipt.status"),
    receiptActive: t(locale, "account.welcome.receipt.active"),
    receiptRenews: t(locale, "account.welcome.receipt.renews"),
    receiptEmpty: t(locale, "account.welcome.receipt.empty"),
    start: t(locale, "account.welcome.start"),
    plan: t(locale, "account.welcome.plan"),
    help: t(locale, "account.welcome.help"),
    pendingTitle: t(locale, "account.welcome.pending.title"),
    pendingLead: t(locale, "account.welcome.pending.lead"),
    failedTitle: t(locale, "account.welcome.failed.title"),
    failedLead: t(locale, "account.welcome.failed.lead"),
    back: t(locale, "account.welcome.back"),
  };
}

/** The onboarding sequence's copy (`/onboarding`), resolved once and passed down as plain strings. */
export function buildOnboardingLabels(locale: Locale): OnboardingLabels {
  return {
    eyebrow: t(locale, "account.onboarding.eyebrow"),
    title: t(locale, "account.onboarding.title"),
    language: {
      title: t(locale, "account.onboarding.language.title"),
      lead: t(locale, "account.onboarding.language.lead"),
      continue: t(locale, "account.onboarding.language.continue"),
    },
    devices: {
      title: t(locale, "account.onboarding.devices.title"),
      lead: t(locale, "account.onboarding.devices.lead"),
      continue: t(locale, "account.onboarding.devices.continue"),
    },
    profile: {
      title: t(locale, "account.onboarding.profile.title"),
      lead: t(locale, "account.onboarding.profile.lead"),
      displayName: t(locale, "account.onboarding.profile.displayName"),
      bio: t(locale, "account.onboarding.profile.bio"),
      continue: t(locale, "account.onboarding.profile.continue"),
      skip: t(locale, "account.onboarding.skip"),
      // The editor island's own copy is the same `account.profile.*` set `/account/profile` uses —
      // a *save* action, kept distinct from the step's `continue` navigation.
      save: t(locale, "account.profile.save"),
      saving: t(locale, "account.profile.saving"),
      saved: t(locale, "account.profile.saved"),
      saveFailed: t(locale, "account.profile.saveFailed"),
      unchangedHint: t(locale, "account.profile.unchangedHint"),
    },
    taste: {
      title: t(locale, "account.onboarding.taste.title"),
      lead: t(locale, "account.onboarding.taste.lead"),
      hint: t(locale, "account.onboarding.taste.hint"),
      selected: t(locale, "account.onboarding.taste.selected"),
      continue: t(locale, "account.onboarding.taste.continue"),
      skip: t(locale, "account.onboarding.skip"),
      saved: t(locale, "account.onboarding.taste.saved"),
      error: t(locale, "account.onboarding.taste.error"),
      signIn: t(locale, "account.onboarding.taste.signIn"),
    },
  };
}

/** The provider's display name for the receipt; an unknown id falls back to the raw name. */
function methodDisplayName(labels: AccountPlanLabels, provider: string): string {
  return provider === "bkash" || provider === "stripe" ? labels.methodNames[provider] : provider;
}

/**
 * Resolves the post-checkout confirmation into client-safe strings. The state is derived from the
 * truth on the account, not the query string alone: a `failed` return is a decline, a confirmed
 * payment is success, and a success return whose webhook has not landed yet is still `pending`, so
 * a reload settles it. Every string and the receipt are pre-resolved (`ADR-002`).
 */
export function buildAccountWelcomeView(
  locale: Locale,
  payment: MembershipPayment | undefined,
  options: { status?: string; renewalDate?: string | null } = {},
): AccountWelcomeView {
  if (options.status === "failed") {
    return { state: "failed", receipt: null };
  }

  if (!payment) {
    return { state: "pending", receipt: null };
  }

  const labels = buildAccountPlanLabels(locale);
  const welcome = buildAccountWelcomeLabels(locale);
  const plan = payment.planCode ? resolvePlanByCode(payment.planCode) : undefined;

  return {
    state: "success",
    receipt: {
      planName: plan
        ? `${labels.tierNames[plan.tier]} · ${labels.termNames[plan.term]}`
        : (payment.planCode ?? welcome.receiptEmpty),
      amount: formatBdt(payment.amountMinor),
      method: methodDisplayName(labels, payment.provider),
      transactionId: payment.gatewayTrxId ?? payment.providerReference ?? welcome.receiptEmpty,
      date: (payment.confirmedAt ?? payment.createdAt).slice(0, 10),
      renewsOn: options.renewalDate ? options.renewalDate.slice(0, 10) : null,
    },
  };
}

/** The `/account/membership` copy for a locale. Called by the membership page at the composition root. */
export function buildAccountMembershipLabels(locale: Locale): AccountMembershipLabels {
  return {
    planTitle: t(locale, "account.membership.planTitle"),
    changePlan: t(locale, "account.membership.changePlan"),
    noPlan: t(locale, "account.membership.noPlan"),
    choosePlan: t(locale, "account.membership.choosePlan"),
    paymentTitle: t(locale, "account.membership.paymentTitle"),
    nextPaymentLabel: t(locale, "account.membership.nextPaymentLabel"),
    nextPayment: t(locale, "account.membership.nextPayment"),
    noUpcomingCharge: t(locale, "account.membership.noUpcomingCharge"),
    methodLabel: t(locale, "account.membership.methodLabel"),
    manageMethod: t(locale, "account.membership.manageMethod"),
    noMethod: t(locale, "account.membership.noMethod"),
    historyTitle: t(locale, "account.membership.historyTitle"),
    historyEmpty: t(locale, "account.membership.historyEmpty"),
    statusNames: {
      pending: t(locale, "account.membership.status.pending"),
      confirmed: t(locale, "account.membership.status.confirmed"),
      failed: t(locale, "account.membership.status.failed"),
      cancelled: t(locale, "account.membership.status.cancelled"),
      refunded: t(locale, "account.membership.status.refunded"),
    },
    cancel: t(locale, "account.membership.cancel"),
    cancelHint: t(locale, "account.membership.cancelHint"),
    cancelConfirm: t(locale, "account.membership.cancelConfirm"),
    cancelKeep: t(locale, "account.membership.cancelKeep"),
    cancelledUntil: t(locale, "account.membership.cancelledUntil"),
    resume: t(locale, "account.membership.resume"),
    resumed: t(locale, "account.membership.resumed"),
    cancelFailed: t(locale, "account.membership.cancelFailed"),
    loadMore: t(locale, "account.membership.loadMore"),
    historyFailed: t(locale, "account.membership.historyFailed"),
    detailShow: t(locale, "account.membership.detail.show"),
    detailHide: t(locale, "account.membership.detail.hide"),
    detailTitle: t(locale, "account.membership.detail.title"),
    detailTransaction: t(locale, "account.membership.detail.transaction"),
    detailReference: t(locale, "account.membership.detail.reference"),
    detailPaidOn: t(locale, "account.membership.detail.paidOn"),
    detailTerm: t(locale, "account.membership.detail.term"),
    detailServicePeriod: t(locale, "account.membership.detail.servicePeriod"),
    detailDays: t(locale, "account.membership.detail.days"),
    detailRefundedOn: t(locale, "account.membership.detail.refundedOn"),
    detailRefundReference: t(locale, "account.membership.detail.refundReference"),
    detailEmpty: t(locale, "account.membership.detail.empty"),
  };
}

/** `"Standard · Quarterly"` for a plan code, or `null` when the code is unknown/absent. */
function planDisplayName(labels: AccountPlanLabels, code: string | undefined): string | null {
  const plan = code ? resolvePlanByCode(code) : undefined;
  return plan ? `${labels.tierNames[plan.tier]} · ${labels.termNames[plan.term]}` : null;
}

/** `"2026-03-04"` + 90 → `"2026-06-02"`, in UTC so the window never shifts by timezone. */
function addDays(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);

  return date.toISOString().slice(0, 10);
}

/**
 * The statuses that earn a line in the member's payment history. An attempt that never settled — an
 * in-flight `pending`, or a `cancelled` checkout the member abandoned — is not history: `startCheckout`
 * records a `pending` row before the provider is ever reached, so a member who keeps retrying without
 * paying would otherwise see one identical row per attempt. A settled payment is one a member can act
 * on: `confirmed` (paid), `refunded`, or `failed`.
 */
const SETTLED_PAYMENT_STATUSES: ReadonlySet<MembershipPaymentStatus> = new Set([
  "confirmed",
  "refunded",
  "failed",
]);

/**
 * Resolves a member's payments into client-safe history rows — the list behind the Membership
 * screen. Shared by the page (the first page) and the "Load more" route so both render identical
 * rows with each payment's receipt already resolved (`ADR-002`).
 *
 * Only settled payments are listed (`SETTLED_PAYMENT_STATUSES`): an abandoned checkout is not
 * history. Filtering happens here, on the resolved rows, so the caller's raw-row keyset cursor is
 * unaffected and "Load more" still pages the same payments.
 */
export function buildAccountMembershipHistoryRows(
  locale: Locale,
  payments: MembershipPayment[],
): AccountMembershipHistoryRow[] {
  const labels = buildAccountMembershipLabels(locale);
  const planLabels = buildAccountPlanLabels(locale);
  const settled = payments.filter((payment) => SETTLED_PAYMENT_STATUSES.has(payment.status));

  return settled.map((payment) => ({
    id: payment.id,
    date: (payment.confirmedAt ?? payment.createdAt).slice(0, 10),
    planName: planDisplayName(planLabels, payment.planCode) ?? payment.planCode ?? "—",
    amount: formatBdt(payment.amountMinor),
    method: methodDisplayName(planLabels, payment.provider),
    status: payment.status,
    statusLabel: labels.statusNames[payment.status],
    detail: {
      transactionId: payment.gatewayTrxId ?? payment.providerReference ?? null,
      reference: payment.providerReference ?? null,
      paidOn: payment.confirmedAt ? payment.confirmedAt.slice(0, 10) : null,
      term: payment.accessDays
        ? labels.detailDays.replace("{days}", String(payment.accessDays))
        : null,
      servicePeriod:
        payment.confirmedAt && payment.accessDays
          ? `${payment.confirmedAt.slice(0, 10)} → ${addDays(payment.confirmedAt.slice(0, 10), payment.accessDays)}`
          : null,
      refundedOn: payment.refundedAt ? payment.refundedAt.slice(0, 10) : null,
      refundReference: payment.refundReference ?? null,
    },
  }));
}

/**
 * The `/account/membership` view (Netflix's Membership screen, adapted): the member's current plan
 * and its entitlements, their payment standing (next charge and method), the cancellation standing,
 * and the payment history with each row's receipt — all as client-safe strings. Gift codes remain
 * out of scope (`subscription-payment-flow.md`). Every string and row is pre-resolved (`ADR-002`).
 */
export function buildAccountMembershipView(
  locale: Locale,
  state: MembershipState,
  latestPayment: MembershipPayment | undefined,
  history: MembershipPayment[],
): AccountMembershipView {
  const labels = buildAccountMembershipLabels(locale);
  const planLabels = buildAccountPlanLabels(locale);

  const plan = state.planCode ? resolvePlanByCode(state.planCode) : undefined;
  const policy = resolveTierPolicy(plan?.tier ?? state.tier);

  const entitlementRows = plan
    ? [
        { label: planLabels.limitQuality, value: `${policy.maxVideoHeight}p` },
        { label: planLabels.limitStreams, value: String(policy.maxConcurrentStreams) },
        { label: planLabels.limitDevices, value: String(policy.maxSignedInDevices) },
        { label: planLabels.limitDownloads, value: String(policy.maxDownloads) },
        {
          label: planLabels.limitDeviceTypes,
          value: planDeviceTypeNames(policy.allowedDeviceTypes, planLabels.deviceTypeNames).join(
            ", ",
          ),
        },
      ]
    : [];

  const nextDate = state.renewalAt ? state.renewalAt.slice(0, 10) : null;
  const nextAmount = plan
    ? formatBdt(plan.amountMinor)
    : latestPayment
      ? formatBdt(latestPayment.amountMinor)
      : null;
  const nextPayment =
    state.status === "active" && nextDate && nextAmount
      ? labels.nextPayment.replace("{amount}", nextAmount).replace("{date}", nextDate)
      : labels.noUpcomingCharge;

  return {
    hasPlan: Boolean(plan),
    planName: planDisplayName(planLabels, state.planCode),
    entitlementRows,
    nextPayment,
    methodName: latestPayment ? methodDisplayName(planLabels, latestPayment.provider) : null,
    cancelAtPeriodEnd: Boolean(state.cancelAtPeriodEnd),
    expiresOn:
      state.status === "active" && state.accessEndsAt ? state.accessEndsAt.slice(0, 10) : null,
    history: buildAccountMembershipHistoryRows(locale, history),
  };
}

/** The `/account/overview` copy for a locale. Called by the overview page at the composition root. */
export function buildAccountOverviewLabels(locale: Locale): AccountOverviewLabels {
  return {
    membershipTitle: t(locale, "account.overview.membershipTitle"),
    quickLinksTitle: t(locale, "account.overview.quickLinksTitle"),
    changePlan: t(locale, "account.overview.changePlan"),
  };
}

/**
 * The `/account/overview` view (Netflix's Account landing, adapted): the plan card and the Quick
 * Links list. The membership line is written by `buildAccountMembershipView` so the two screens
 * share one source for the "next charge" phrasing (`ADR-002` — every string pre-resolved).
 */
export function buildAccountOverviewView(
  locale: Locale,
  state: MembershipState,
  latestPayment: MembershipPayment | undefined,
): AccountOverviewView {
  const membership = buildAccountMembershipView(locale, state, latestPayment, []);

  return {
    planName: membership.planName,
    membershipLine: membership.hasPlan ? membership.nextPayment : t(locale, "account.overview.noPlan"),
    quickLinks: [
      { label: t(locale, "account.overview.changePlan"), href: "/account/plan" },
      { label: t(locale, "account.overview.manageDevices"), href: "/account/devices" },
      { label: t(locale, "account.overview.updatePassword"), href: "/account/security" },
      { label: t(locale, "account.overview.editProfile"), href: "/account/profile" },
    ],
  };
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
    confirmSignOutAll: t(locale, "account.devices.confirmSignOutAll"),
    cancelSignOutAll: t(locale, "account.devices.cancelSignOutAll"),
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
