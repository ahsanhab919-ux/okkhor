import { t, type Locale, type MessageKey } from "@/src/modules/experience/i18n";
import type {
  ScholarOsAnalyticsLabels,
  ScholarOsCreatorStudioLabels,
  ScholarOsPermissionsLabels,
  ScholarOsRepositoryLabels,
  ScholarOsRevenueLabels,
  ScholarOsScreen,
  ScholarOsWalletLabels,
} from "@/src/modules/experience/ui/scholar-os/types";

/**
 * The Scholar OS shell's copy keys and routes, shared by the shell layout and the screen pages so
 * the mapping is declared once. The keys live in `messages/<locale>/core.ts` under
 * `shell.scholarOs.*` (`bangla-localization-slice.md` §5).
 */
export const SCREEN_LABEL_KEYS: Record<ScholarOsScreen, MessageKey> = {
  analytics: "shell.scholarOs.screen.analytics",
  "creator-studio": "shell.scholarOs.screen.creator-studio",
  repository: "shell.scholarOs.screen.repository",
  revenue: "shell.scholarOs.screen.revenue",
  wallet: "shell.scholarOs.screen.wallet",
  permissions: "shell.scholarOs.screen.permissions",
};

export const SCREEN_SHORT_LABEL_KEYS: Record<ScholarOsScreen, MessageKey> = {
  analytics: "shell.scholarOs.screen.analytics.short",
  "creator-studio": "shell.scholarOs.screen.creator-studio.short",
  repository: "shell.scholarOs.screen.repository.short",
  revenue: "shell.scholarOs.screen.revenue.short",
  wallet: "shell.scholarOs.screen.wallet.short",
  permissions: "shell.scholarOs.screen.permissions.short",
};

export const SCREEN_TAB_KEYS: Record<ScholarOsScreen, MessageKey> = {
  analytics: "shell.scholarOs.tab.analytics",
  "creator-studio": "shell.scholarOs.tab.creator-studio",
  repository: "shell.scholarOs.tab.repository",
  revenue: "shell.scholarOs.tab.revenue",
  wallet: "shell.scholarOs.tab.wallet",
  permissions: "shell.scholarOs.tab.permissions",
};

/** The real route a workspace screen lives at. */
export function screenHref(screen: ScholarOsScreen): string {
  return `/scholar-os/${screen}`;
}

/**
 * Resolves the Analytics screen's copy in the active locale, kept here beside the shell's own key
 * maps so every `shell.scholarOs.*` key the composition root looks up lives in one file. The
 * `{range}` placeholder in `trends.subtitle` and `exportedToast` is filled client-side, once the
 * member's selected range is known.
 */
export function analyticsLabels(locale: Locale): ScholarOsAnalyticsLabels {
  return {
    eyebrow: t(locale, "shell.scholarOs.analytics.eyebrow"),
    title: t(locale, "shell.scholarOs.analytics.title"),
    lead: t(locale, "shell.scholarOs.analytics.lead"),
    rangeLabels: {
      "7d": t(locale, "shell.scholarOs.analytics.range.7d"),
      "30d": t(locale, "shell.scholarOs.analytics.range.30d"),
      quarter: t(locale, "shell.scholarOs.analytics.range.quarter"),
    },
    exportReport: t(locale, "shell.scholarOs.analytics.exportReport"),
    exportedToastTemplate: t(locale, "shell.scholarOs.analytics.exportedToast"),
    scopeNote: t(locale, "shell.scholarOs.analytics.scopeNote"),
    scopeBadge: t(locale, "shell.scholarOs.analytics.scopeBadge"),
    noData: t(locale, "shell.scholarOs.analytics.noData"),
    counts: {
      published: t(locale, "shell.scholarOs.analytics.counts.published"),
      videos: t(locale, "shell.scholarOs.analytics.counts.videos"),
      inReview: t(locale, "shell.scholarOs.analytics.counts.inReview"),
      drafts: t(locale, "shell.scholarOs.analytics.counts.drafts"),
    },
    kpi: {
      watchTime: t(locale, "shell.scholarOs.analytics.kpi.watchTime"),
      completions: t(locale, "shell.scholarOs.analytics.kpi.completions"),
      completionRate: t(locale, "shell.scholarOs.analytics.kpi.completionRate"),
      activeViewers: t(locale, "shell.scholarOs.analytics.kpi.activeViewers"),
    },
    trends: {
      title: t(locale, "shell.scholarOs.analytics.trends.title"),
      subtitleTemplate: t(locale, "shell.scholarOs.analytics.trends.subtitle"),
      views: t(locale, "shell.scholarOs.analytics.trends.views"),
      completions: t(locale, "shell.scholarOs.analytics.trends.completions"),
      empty: t(locale, "shell.scholarOs.analytics.trends.empty"),
    },
    videos: {
      title: t(locale, "shell.scholarOs.analytics.videos.title"),
      subtitle: t(locale, "shell.scholarOs.analytics.videos.subtitle"),
      empty: t(locale, "shell.scholarOs.analytics.videos.empty"),
      open: t(locale, "shell.scholarOs.analytics.videos.open"),
      statusLabels: {
        draft: t(locale, "shell.scholarOs.analytics.videos.status.draft"),
        submitted: t(locale, "shell.scholarOs.analytics.videos.status.submitted"),
        under_review: t(locale, "shell.scholarOs.analytics.videos.status.under_review"),
        published: t(locale, "shell.scholarOs.analytics.videos.status.published"),
        changes_requested: t(locale, "shell.scholarOs.analytics.videos.status.changes_requested"),
        removed: t(locale, "shell.scholarOs.analytics.videos.status.removed"),
      },
    },
    cohort: {
      title: t(locale, "shell.scholarOs.analytics.cohort.title"),
      subtitle: t(locale, "shell.scholarOs.analytics.cohort.subtitle"),
      window: t(locale, "shell.scholarOs.analytics.cohort.window"),
      cohort: t(locale, "shell.scholarOs.analytics.cohort.header.cohort"),
      scholars: t(locale, "shell.scholarOs.analytics.cohort.header.scholars"),
      week1: t(locale, "shell.scholarOs.analytics.cohort.header.week1"),
      week2: t(locale, "shell.scholarOs.analytics.cohort.header.week2"),
      week3: t(locale, "shell.scholarOs.analytics.cohort.header.week3"),
      week4: t(locale, "shell.scholarOs.analytics.cohort.header.week4"),
    },
    funnel: {
      title: t(locale, "shell.scholarOs.analytics.funnel.title"),
      subtitle: t(locale, "shell.scholarOs.analytics.funnel.subtitle"),
      sample: t(locale, "shell.scholarOs.analytics.funnel.stage.sample"),
      checkout: t(locale, "shell.scholarOs.analytics.funnel.stage.checkout"),
      purchase: t(locale, "shell.scholarOs.analytics.funnel.stage.purchase"),
      playback: t(locale, "shell.scholarOs.analytics.funnel.stage.playback"),
    },
    income: {
      title: t(locale, "shell.scholarOs.analytics.income.title"),
      subtitle: t(locale, "shell.scholarOs.analytics.income.subtitle"),
      settled: t(locale, "shell.scholarOs.analytics.income.settled"),
      pending: t(locale, "shell.scholarOs.analytics.income.pending"),
      lifetime: t(locale, "shell.scholarOs.analytics.income.lifetime"),
      entries: t(locale, "shell.scholarOs.analytics.income.entries"),
      empty: t(locale, "shell.scholarOs.analytics.income.empty"),
    },
  };
}

/**
 * Resolves the Creator Studio screen's copy in the active locale. The `{tag}`, `{name}`, `{price}`
 * and `{count}` placeholders in the `…Template` fields are filled client-side, once the member's
 * live form values are known.
 */
export function creatorStudioLabels(locale: Locale): ScholarOsCreatorStudioLabels {
  return {
    eyebrow: t(locale, "shell.scholarOs.creatorStudio.eyebrow"),
    secureVault: t(locale, "shell.scholarOs.creatorStudio.secureVault"),
    encryption: t(locale, "shell.scholarOs.creatorStudio.encryption"),
    title: t(locale, "shell.scholarOs.creatorStudio.title"),
    lead: t(locale, "shell.scholarOs.creatorStudio.lead"),
    discard: t(locale, "shell.scholarOs.creatorStudio.discard"),
    publish: t(locale, "shell.scholarOs.creatorStudio.publish"),
    media: {
      title: t(locale, "shell.scholarOs.creatorStudio.media.title"),
      lead: t(locale, "shell.scholarOs.creatorStudio.media.lead"),
      native: t(locale, "shell.scholarOs.creatorStudio.media.native"),
      youtube: t(locale, "shell.scholarOs.creatorStudio.media.youtube"),
      dropTitle: t(locale, "shell.scholarOs.creatorStudio.media.dropTitle"),
      dropHint: t(locale, "shell.scholarOs.creatorStudio.media.dropHint"),
      chooseFile: t(locale, "shell.scholarOs.creatorStudio.media.chooseFile"),
      changeFile: t(locale, "shell.scholarOs.creatorStudio.media.changeFile"),
      youtubeLabel: t(locale, "shell.scholarOs.creatorStudio.media.youtubeLabel"),
    },
    metadata: {
      title: t(locale, "shell.scholarOs.creatorStudio.metadata.title"),
      badge: t(locale, "shell.scholarOs.creatorStudio.metadata.badge"),
      englishTitle: t(locale, "shell.scholarOs.creatorStudio.metadata.englishTitle"),
      banglaTitle: t(locale, "shell.scholarOs.creatorStudio.metadata.banglaTitle"),
      abstract: t(locale, "shell.scholarOs.creatorStudio.metadata.abstract"),
      tags: t(locale, "shell.scholarOs.creatorStudio.metadata.tags"),
      addTag: t(locale, "shell.scholarOs.creatorStudio.metadata.addTag"),
      addTagConfirm: t(locale, "shell.scholarOs.creatorStudio.metadata.addTagConfirm"),
      removeTagTemplate: t(locale, "shell.scholarOs.creatorStudio.metadata.removeTag"),
    },
    assets: {
      title: t(locale, "shell.scholarOs.creatorStudio.assets.title"),
      lead: t(locale, "shell.scholarOs.creatorStudio.assets.lead"),
      uploadHint: t(locale, "shell.scholarOs.creatorStudio.assets.uploadHint"),
      addFile: t(locale, "shell.scholarOs.creatorStudio.assets.addFile"),
      paidBundleItem: t(locale, "shell.scholarOs.creatorStudio.assets.paidBundleItem"),
      attach: t(locale, "shell.scholarOs.creatorStudio.assets.attach"),
      paidLabelTemplate: t(locale, "shell.scholarOs.creatorStudio.assets.paidLabel"),
      free: t(locale, "shell.scholarOs.creatorStudio.assets.free"),
      removeFileTemplate: t(locale, "shell.scholarOs.creatorStudio.assets.removeFile"),
    },
    pricing: {
      title: t(locale, "shell.scholarOs.creatorStudio.pricing.title"),
      allowPaid: t(locale, "shell.scholarOs.creatorStudio.pricing.allowPaid"),
      hint: t(locale, "shell.scholarOs.creatorStudio.pricing.hint"),
      priceLabel: t(locale, "shell.scholarOs.creatorStudio.pricing.priceLabel"),
      creatorNet: t(locale, "shell.scholarOs.creatorStudio.pricing.creatorNet"),
      perLicense: t(locale, "shell.scholarOs.creatorStudio.pricing.perLicense"),
    },
    visibility: {
      title: t(locale, "shell.scholarOs.creatorStudio.visibility.title"),
      options: {
        Public: {
          title: t(locale, "shell.scholarOs.creatorStudio.visibility.public.title"),
          desc: t(locale, "shell.scholarOs.creatorStudio.visibility.public.desc"),
        },
        Subscriber: {
          title: t(locale, "shell.scholarOs.creatorStudio.visibility.subscriber.title"),
          desc: t(locale, "shell.scholarOs.creatorStudio.visibility.subscriber.desc"),
        },
        Private: {
          title: t(locale, "shell.scholarOs.creatorStudio.visibility.private.title"),
          desc: t(locale, "shell.scholarOs.creatorStudio.visibility.private.desc"),
        },
      },
      labels: {
        Public: t(locale, "shell.scholarOs.creatorStudio.visibility.public.label"),
        Subscriber: t(locale, "shell.scholarOs.creatorStudio.visibility.subscriber.label"),
        Private: t(locale, "shell.scholarOs.creatorStudio.visibility.private.label"),
      },
    },
    preview: {
      title: t(locale, "shell.scholarOs.creatorStudio.preview.title"),
      nativeBadge: t(locale, "shell.scholarOs.creatorStudio.preview.nativeBadge"),
      streamBadge: t(locale, "shell.scholarOs.creatorStudio.preview.streamBadge"),
      openAccess: t(locale, "shell.scholarOs.creatorStudio.preview.openAccess"),
      untitled: t(locale, "shell.scholarOs.creatorStudio.preview.untitled"),
      coverAlt: t(locale, "shell.scholarOs.creatorStudio.preview.coverAlt"),
      openAccessNote: t(locale, "shell.scholarOs.creatorStudio.preview.openAccessNote"),
      filesCountTemplate: t(locale, "shell.scholarOs.creatorStudio.preview.files"),
    },
    publishing: t(locale, "shell.scholarOs.creatorStudio.publishing"),
    toast: {
      fileAttachedTemplate: t(locale, "shell.scholarOs.creatorStudio.toast.fileAttached"),
      attachmentAddedTemplate: t(locale, "shell.scholarOs.creatorStudio.toast.attachmentAdded"),
      discarded: t(locale, "shell.scholarOs.creatorStudio.toast.discarded"),
      missingTitle: t(locale, "shell.scholarOs.creatorStudio.toast.missingTitle"),
      publishedTemplate: t(locale, "shell.scholarOs.creatorStudio.toast.published"),
      publishFailed: t(locale, "shell.scholarOs.creatorStudio.toast.publishFailed"),
      uploadFailedTemplate: t(locale, "shell.scholarOs.creatorStudio.toast.uploadFailed"),
      storageUnavailable: t(locale, "shell.scholarOs.creatorStudio.toast.storageUnavailable"),
    },
  };
}

export function repositoryLabels(locale: Locale): ScholarOsRepositoryLabels {
  return {
    eyebrow: t(locale, "shell.scholarOs.repository.eyebrow"),
    title: t(locale, "shell.scholarOs.repository.title"),
    lead: t(locale, "shell.scholarOs.repository.lead"),
    activeCountTemplate: t(locale, "shell.scholarOs.repository.activeCount"),
    searchPlaceholder: t(locale, "shell.scholarOs.repository.searchPlaceholder"),
    filterAll: t(locale, "shell.scholarOs.repository.filterAll"),
    newResearch: t(locale, "shell.scholarOs.repository.newResearch"),
    bulkUpload: t(locale, "shell.scholarOs.repository.bulkUpload"),
    colTitle: t(locale, "shell.scholarOs.repository.colTitle"),
    colStatus: t(locale, "shell.scholarOs.repository.colStatus"),
    colTags: t(locale, "shell.scholarOs.repository.colTags"),
    colUpdated: t(locale, "shell.scholarOs.repository.colUpdated"),
    colActions: t(locale, "shell.scholarOs.repository.colActions"),
    openArchive: t(locale, "shell.scholarOs.repository.openArchive"),
    editStudio: t(locale, "shell.scholarOs.repository.editStudio"),
    submitReview: t(locale, "shell.scholarOs.repository.submitReview"),
    submittedToastTemplate: t(locale, "shell.scholarOs.repository.submittedToast"),
    submitFailedToast: t(locale, "shell.scholarOs.repository.submitFailedToast"),
    emptyTitle: t(locale, "shell.scholarOs.repository.emptyTitle"),
    emptyLead: t(locale, "shell.scholarOs.repository.emptyLead"),
    summaryTitle: t(locale, "shell.scholarOs.repository.summaryTitle"),
    mediaBatchesTitle: t(locale, "shell.scholarOs.repository.mediaBatchesTitle"),
    mediaBatchesEmpty: t(locale, "shell.scholarOs.repository.mediaBatchesEmpty"),
    statusLabels: {
      draft: t(locale, "shell.scholarOs.repository.status.draft"),
      submitted: t(locale, "shell.scholarOs.repository.status.submitted"),
      under_review: t(locale, "shell.scholarOs.repository.status.under_review"),
      published: t(locale, "shell.scholarOs.repository.status.published"),
      changes_requested: t(locale, "shell.scholarOs.repository.status.changes_requested"),
      removed: t(locale, "shell.scholarOs.repository.status.removed"),
    },
  };
}

export function revenueLabels(locale: Locale): ScholarOsRevenueLabels {
  return {
    eyebrow: t(locale, "shell.scholarOs.revenue.eyebrow"),
    title: t(locale, "shell.scholarOs.revenue.title"),
    lead: t(locale, "shell.scholarOs.revenue.lead"),
    rangeLabels: {
      realtime: t(locale, "shell.scholarOs.revenue.range.realtime"),
      "30d": t(locale, "shell.scholarOs.revenue.range.30d"),
      yearly: t(locale, "shell.scholarOs.revenue.range.yearly"),
    },
    netBalance: t(locale, "shell.scholarOs.revenue.netBalance"),
    pendingNoteTemplate: t(locale, "shell.scholarOs.revenue.pendingNote"),
    withdraw: t(locale, "shell.scholarOs.revenue.withdraw"),
    newAsset: t(locale, "shell.scholarOs.revenue.newAsset"),
    publishedCount: t(locale, "shell.scholarOs.revenue.publishedCount"),
    payoutMethods: t(locale, "shell.scholarOs.revenue.payoutMethods"),
    railReady: t(locale, "shell.scholarOs.revenue.railReady"),
    railNotice: t(locale, "shell.scholarOs.revenue.railNotice"),
    portfolioTitle: t(locale, "shell.scholarOs.revenue.portfolioTitle"),
    filterAllCategories: t(locale, "shell.scholarOs.revenue.filterAllCategories"),
    emptyPortfolio: t(locale, "shell.scholarOs.revenue.emptyPortfolio"),
  };
}

export function walletLabels(locale: Locale): ScholarOsWalletLabels {
  return {
    eyebrow: t(locale, "shell.scholarOs.wallet.eyebrow"),
    title: t(locale, "shell.scholarOs.wallet.title"),
    lead: t(locale, "shell.scholarOs.wallet.lead"),
    exportCsv: t(locale, "shell.scholarOs.wallet.exportCsv"),
    exportStatement: t(locale, "shell.scholarOs.wallet.exportStatement"),
    exportedCsvToast: t(locale, "shell.scholarOs.wallet.exportedCsvToast"),
    exportedHtmlToast: t(locale, "shell.scholarOs.wallet.exportedHtmlToast"),
    available: t(locale, "shell.scholarOs.wallet.available"),
    pending: t(locale, "shell.scholarOs.wallet.pending"),
    lifetime: t(locale, "shell.scholarOs.wallet.lifetime"),
    withdrawTitle: t(locale, "shell.scholarOs.wallet.withdrawTitle"),
    withdrawSubtitle: t(locale, "shell.scholarOs.wallet.withdrawSubtitle"),
    withdrawUnavailable: t(locale, "shell.scholarOs.wallet.withdrawUnavailable"),
    amountLabel: t(locale, "shell.scholarOs.wallet.amountLabel"),
    amountPlaceholder: t(locale, "shell.scholarOs.wallet.amountPlaceholder"),
    methodLabel: t(locale, "shell.scholarOs.wallet.methodLabel"),
    methodLabels: {
      bkash: t(locale, "shell.scholarOs.wallet.method.bkash"),
      nagad: t(locale, "shell.scholarOs.wallet.method.nagad"),
      beftn: t(locale, "shell.scholarOs.wallet.method.beftn"),
    },
    accountLabel: t(locale, "shell.scholarOs.wallet.accountLabel"),
    accountPlaceholder: t(locale, "shell.scholarOs.wallet.accountPlaceholder"),
    submitRequest: t(locale, "shell.scholarOs.wallet.submitRequest"),
    submitting: t(locale, "shell.scholarOs.wallet.submitting"),
    requestSuccessToast: t(locale, "shell.scholarOs.wallet.requestSuccessToast"),
    requestErrorToast: t(locale, "shell.scholarOs.wallet.requestErrorToast"),
    invalidAmount: t(locale, "shell.scholarOs.wallet.invalidAmount"),
    invalidAccount: t(locale, "shell.scholarOs.wallet.invalidAccount"),
    requestsTitle: t(locale, "shell.scholarOs.wallet.requestsTitle"),
    emptyRequests: t(locale, "shell.scholarOs.wallet.emptyRequests"),
    statusLabels: {
      requested: t(locale, "shell.scholarOs.wallet.status.requested"),
      approved: t(locale, "shell.scholarOs.wallet.status.approved"),
      paid: t(locale, "shell.scholarOs.wallet.status.paid"),
      rejected: t(locale, "shell.scholarOs.wallet.status.rejected"),
    },
    decideApprove: t(locale, "shell.scholarOs.wallet.decideApprove"),
    decidePaid: t(locale, "shell.scholarOs.wallet.decidePaid"),
    decideReject: t(locale, "shell.scholarOs.wallet.decideReject"),
    decideSuccessToast: t(locale, "shell.scholarOs.wallet.decideSuccessToast"),
    decideErrorToast: t(locale, "shell.scholarOs.wallet.decideErrorToast"),
    ledgerTitle: t(locale, "shell.scholarOs.wallet.ledgerTitle"),
    searchPlaceholder: t(locale, "shell.scholarOs.wallet.searchPlaceholder"),
    filterAll: t(locale, "shell.scholarOs.wallet.filterAll"),
    filterSettled: t(locale, "shell.scholarOs.wallet.filterSettled"),
    filterPending: t(locale, "shell.scholarOs.wallet.filterPending"),
    emptyLedger: t(locale, "shell.scholarOs.wallet.emptyLedger"),
  };
}

export function permissionsLabels(locale: Locale): ScholarOsPermissionsLabels {
  return {
    eyebrow: t(locale, "shell.scholarOs.permissions.eyebrow"),
    title: t(locale, "shell.scholarOs.permissions.title"),
    lead: t(locale, "shell.scholarOs.permissions.lead"),
    rolesTitle: t(locale, "shell.scholarOs.permissions.rolesTitle"),
    sessionsTitle: t(locale, "shell.scholarOs.permissions.sessionsTitle"),
    sessionsCountTemplate: t(locale, "shell.scholarOs.permissions.sessionsCount"),
    manageSecurity: t(locale, "shell.scholarOs.permissions.manageSecurity"),
    verificationTitle: t(locale, "shell.scholarOs.permissions.verificationTitle"),
    verificationNone: t(locale, "shell.scholarOs.permissions.verificationNone"),
    openVerification: t(locale, "shell.scholarOs.permissions.openVerification"),
    openAdmin: t(locale, "shell.scholarOs.permissions.openAdmin"),
    matrixTitle: t(locale, "shell.scholarOs.permissions.matrixTitle"),
    colCapability: t(locale, "shell.scholarOs.permissions.colCapability"),
    colLearner: t(locale, "shell.scholarOs.permissions.colLearner"),
    colScholar: t(locale, "shell.scholarOs.permissions.colScholar"),
    colAdmin: t(locale, "shell.scholarOs.permissions.colAdmin"),
  };
}
