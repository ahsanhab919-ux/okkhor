/**
 * The Scholar OS shell's shared vocabulary: the okhor-new `ScholarOsShell` screens plus the
 * serializable props the composition root (`app/(okhor)/scholar-os/layout.tsx`) hands the client
 * island. Every field is a plain value, so no catalog or session object crosses the boundary
 * (`ADR-002`).
 */

import type { PayoutMethod, PayoutStatus } from "@/src/modules/payouts/domain/payout-types";

/** The six workspace screens the shell navigates between (okhor-new `activeScreen`). */
export type ScholarOsScreen =
  | "analytics"
  | "creator-studio"
  | "repository"
  | "revenue"
  | "wallet"
  | "permissions";

/** The nav order (okhor-new `SIDEBAR_ITEMS`), which also drives the mobile bottom bar. */
export const SCHOLAR_OS_SCREENS: readonly ScholarOsScreen[] = [
  "analytics",
  "creator-studio",
  "repository",
  "revenue",
  "wallet",
  "permissions",
];

/** The Material Symbols ligature per screen (okhor-new `SIDEBAR_ITEMS[].icon`). */
export const SCHOLAR_OS_SCREEN_ICONS: Record<ScholarOsScreen, string> = {
  analytics: "dashboard",
  "creator-studio": "video_library",
  repository: "database",
  revenue: "payments",
  wallet: "account_balance_wallet",
  permissions: "admin_panel_settings",
};

/** The value the sidebar logo mark renders (okhor-new `sidebarIcon` default). */
export const SCHOLAR_OS_SIDEBAR_ICON = "terminal";

/** Narrows a route segment to a known screen, so an unknown `/scholar-os/*` path can 404. */
export function isScholarOsScreen(value: string): value is ScholarOsScreen {
  return (SCHOLAR_OS_SCREENS as readonly string[]).includes(value);
}

/** One sidebar / bottom-bar entry: the screen, its real route, and its localized copy. */
export type ScholarOsNavItem = {
  screen: ScholarOsScreen;
  href: string;
  label: string;
  shortLabel: string;
  icon: string;
};

/** One sticky-header tab (okhor-new `TOP_TABS`). */
export type ScholarOsTab = {
  screen: ScholarOsScreen;
  href: string;
  label: string;
};

/** The chrome copy, resolved in the active locale at the composition root. */
export type ScholarOsShellLabels = {
  sidebarTitle: string;
  sidebarSubtitle: string;
  brand: string;
  /** The sidebar logo mark's Material Symbols ligature (not copy, but bundled with the labels). */
  sidebarIcon: string;
  returnToArchiveTitle: string;
  newUpload: string;
  allEpisodes: string;
  support: string;
  exit: string;
  backToArchive: string;
  openMenu: string;
  toggleTheme: string;
  toggleThemeTitle: string;
  notifications: string;
  settings: string;
  openProfile: string;
  dismissToast: string;
  supportToast: string;
};

/** The signed-in member, flattened to display strings (okhor-new `user.name` / `user.tier`). */
export type ScholarOsViewer = {
  name: string;
  initials: string;
  tierBadge: string;
};

/** The Analytics dashboard's range presets (okhor-new `AnalyticsRange`). */
export type ScholarOsAnalyticsRange = "7d" | "30d" | "quarter";

/**
 * The Analytics screen's copy, resolved in the active locale at the composition root. It is a
 * creator-scoped dashboard — the scholar's own published videos and their channel income — so every
 * key describes the creator's channel rather than the whole platform. Every value is a plain string
 * (or a record of plain strings), so the catalog never reaches the client (`ADR-002`); the
 * `subtitleTemplate` and `exportedToastTemplate` fields carry a `{range}` placeholder the island
 * fills with the active preset.
 */
export type ScholarOsAnalyticsLabels = {
  eyebrow: string;
  title: string;
  lead: string;
  rangeLabels: Record<ScholarOsAnalyticsRange, string>;
  exportReport: string;
  exportedToastTemplate: string;
  /** The creator-scope disclaimer strip shown under the header. */
  scopeNote: string;
  scopeBadge: string;
  /** The placeholder a live metric falls back to before any telemetry exists. */
  noData: string;
  /** The creator-counts strip: their research items by lifecycle status plus their video total. */
  counts: {
    published: string;
    videos: string;
    inReview: string;
    drafts: string;
  };
  kpi: {
    watchTime: string;
    completions: string;
    completionRate: string;
    activeViewers: string;
  };
  trends: {
    title: string;
    subtitleTemplate: string;
    views: string;
    completions: string;
    /** Shown in place of the chart when the creator has no watch telemetry yet. */
    empty: string;
  };
  videos: {
    title: string;
    subtitle: string;
    empty: string;
    /** The link label routing to a video's watch page. */
    open: string;
    statusLabels: Record<ScholarOsRepositoryItem["status"], string>;
  };
  cohort: {
    title: string;
    subtitle: string;
    window: string;
    cohort: string;
    scholars: string;
    week1: string;
    week2: string;
    week3: string;
    week4: string;
  };
  funnel: {
    title: string;
    subtitle: string;
    sample: string;
    checkout: string;
    purchase: string;
    playback: string;
  };
  income: {
    title: string;
    subtitle: string;
    settled: string;
    pending: string;
    lifetime: string;
    entries: string;
    /** Shown when no revenue has been attributed to the creator's channel yet. */
    empty: string;
  };
};

/** The archive visibility a creator picks for a new manuscript (okhor-new `VaultPermissionLevel`). */
export type ScholarOsCreatorStudioVisibility = "Public" | "Subscriber" | "Private";

/**
 * The Creator Studio screen's copy, resolved in the active locale at the composition root. Every
 * value is a plain string (or a record of plain strings), so the catalog never reaches the client
 * (`ADR-002`). The `…Template` fields carry a single `{…}` placeholder the island fills with live
 * form values (a tag, a filename, an attachment count).
 */
export type ScholarOsCreatorStudioLabels = {
  eyebrow: string;
  secureVault: string;
  encryption: string;
  title: string;
  lead: string;
  discard: string;
  publish: string;
  media: {
    title: string;
    lead: string;
    native: string;
    youtube: string;
    dropTitle: string;
    dropHint: string;
    chooseFile: string;
    changeFile: string;
    youtubeLabel: string;
  };
  metadata: {
    title: string;
    badge: string;
    englishTitle: string;
    banglaTitle: string;
    abstract: string;
    tags: string;
    addTag: string;
    addTagConfirm: string;
    removeTagTemplate: string;
  };
  assets: {
    title: string;
    lead: string;
    uploadHint: string;
    addFile: string;
    paidBundleItem: string;
    attach: string;
    paidLabelTemplate: string;
    free: string;
    removeFileTemplate: string;
  };
  pricing: {
    title: string;
    allowPaid: string;
    hint: string;
    priceLabel: string;
    creatorNet: string;
    perLicense: string;
  };
  visibility: {
    title: string;
    options: Record<ScholarOsCreatorStudioVisibility, { title: string; desc: string }>;
    labels: Record<ScholarOsCreatorStudioVisibility, string>;
  };
  preview: {
    title: string;
    nativeBadge: string;
    streamBadge: string;
    openAccess: string;
    untitled: string;
    coverAlt: string;
    openAccessNote: string;
    filesCountTemplate: string;
  };
  publishing: string;
  toast: {
    fileAttachedTemplate: string;
    attachmentAddedTemplate: string;
    discarded: string;
    missingTitle: string;
    publishedTemplate: string;
    publishFailed: string;
    uploadFailedTemplate: string;
    storageUnavailable: string;
  };
};

/**
 * One range preset's live watch rollup, resolved at the composition root from the watch telemetry
 * of the creator's own videos. These are the values that back the KPI cards and the engagement
 * chart; a range is absent when no telemetry source is configured.
 */
export type ScholarOsAnalyticsRangeMetrics = {
  /** Total watched seconds across the window, over the creator's own videos. */
  watchTimeSeconds: number;
  /** How many progress records fall in the window, so the island can tell "no data" from "0%". */
  totalRecords: number;
  /** One-decimal share of progressed titles that reached completion; 0 when there are no records. */
  completionRate: number;
  /** Distinct members with at least one watched title in the window. */
  activeUsers: number;
  /** The engagement series, one entry per bucket, oldest first. */
  series: { bucket: string; records: number; completions: number }[];
  /**
   * The creator-scoped commerce funnel for this range, tallied from `analytics_events` limited to
   * the creator's own episodes; absent when no event source is wired.
   */
  funnel?: ScholarOsAnalyticsFunnelRow[];
};

/** One weekly return-rate cohort row, resolved from the watch telemetry of the creator's videos. */
export type ScholarOsAnalyticsCohort = {
  weekStart: string;
  users: number;
  retention: [number, number, number, number];
};

/** The four commerce-funnel stages the Analytics panel renders, in delivery order. */
export type ScholarOsAnalyticsFunnelStage = "sample" | "checkout" | "purchase" | "playback";

/** One live funnel stage with its event tally, resolved from `analytics_events`. */
export type ScholarOsAnalyticsFunnelRow = {
  stage: ScholarOsAnalyticsFunnelStage;
  count: number;
};

/** One video the creator owns, for the Analytics "Your Videos" list. */
export type ScholarOsAnalyticsVideoRow = {
  id: string;
  title: string;
  status: ScholarOsRepositoryItem["status"];
  /** ISO-8601 publish instant; absent while the video is not published. */
  publishedAt?: string;
  /** The live route the video plays at, when it has one. */
  href?: string;
};

/**
 * The creator's channel income, rolled up from the payments ledger entries attributed to them. The
 * amounts are formatted at the composition root (`formatTaka`) so the island stays locale-agnostic.
 */
export type ScholarOsAnalyticsIncome = {
  settled: string;
  pending: string;
  lifetime: string;
  entryCount: number;
};

/**
 * Live, creator-scoped metrics passed from the server composition root into Analytics: the scholar's
 * own videos and their channel income, never a platform-wide rollup.
 */
export type ScholarOsAnalyticsLiveMetrics = {
  /** The creator's own research items by lifecycle status. */
  publishedCount: number;
  inReviewCount: number;
  draftCount: number;
  /** How many videos the creator owns across every status. */
  videoCount: number;
  /** The creator's videos, newest-published first. */
  videos: ScholarOsAnalyticsVideoRow[];
  /** The creator's channel income from the attributed payments ledger. */
  income: ScholarOsAnalyticsIncome;
  /** Live watch rollups per range preset; absent when no telemetry repository is wired. */
  ranges?: Record<ScholarOsAnalyticsRange, ScholarOsAnalyticsRangeMetrics>;
  /** Live weekly retention cohorts, newest first; absent when no telemetry repository is wired. */
  cohorts?: ScholarOsAnalyticsCohort[];
};

/** Serializable manuscript row handed to the Repository client island. */
export type ScholarOsRepositoryItem = {
  id: string;
  title: string;
  status: "draft" | "submitted" | "under_review" | "published" | "changes_requested" | "removed";
  tags: string[];
  hasBanglaSummary: boolean;
  updatedAt: string;
  canEdit: boolean;
};

/** Serializable R2 media batch summary handed to admin viewers in Repository. */
export type ScholarOsMediaBatchRow = {
  id: string;
  label: string;
  status: string;
  assetCount: number;
  uploadedCount: number;
  updatedAt: string;
};

export type ScholarOsRepositoryLabels = {
  eyebrow: string;
  title: string;
  lead: string;
  activeCountTemplate: string;
  searchPlaceholder: string;
  filterAll: string;
  newResearch: string;
  bulkUpload: string;
  colTitle: string;
  colStatus: string;
  colTags: string;
  colUpdated: string;
  colActions: string;
  openArchive: string;
  editStudio: string;
  submitReview: string;
  submittedToastTemplate: string;
  submitFailedToast: string;
  emptyTitle: string;
  emptyLead: string;
  summaryTitle: string;
  mediaBatchesTitle: string;
  mediaBatchesEmpty: string;
  statusLabels: Record<ScholarOsRepositoryItem["status"], string>;
};

export type ScholarOsRevenuePortfolioItem = {
  id: string;
  title: string;
  tags: string[];
  publishedAt: string;
};

export type ScholarOsRevenueLabels = {
  eyebrow: string;
  title: string;
  lead: string;
  rangeLabels: Record<"realtime" | "30d" | "yearly", string>;
  netBalance: string;
  pendingNoteTemplate: string;
  withdraw: string;
  newAsset: string;
  publishedCount: string;
  payoutMethods: string;
  railReady: string;
  railNotice: string;
  portfolioTitle: string;
  filterAllCategories: string;
  emptyPortfolio: string;
};

export type ScholarOsLedgerRow = {
  id: string;
  label: string;
  source: string;
  amount: number;
  status: "pending" | "settled";
  recordedAt: string;
  /** The scholar whose channel this entry is attributed to, when an administrator set one. */
  attributedScholarName?: string;
};

/**
 * One withdrawal request as the Wallet screen renders it: the destination rail, the requested amount,
 * and the decision trail. A scholar sees their own; an administrator sees the whole queue.
 */
export type ScholarOsPayoutRow = {
  id: string;
  amount: number;
  method: PayoutMethod;
  accountReference: string;
  status: PayoutStatus;
  requestedAt: string;
  note?: string;
};

export type ScholarOsWalletLabels = {
  eyebrow: string;
  title: string;
  lead: string;
  exportCsv: string;
  exportStatement: string;
  exportedCsvToast: string;
  exportedHtmlToast: string;
  available: string;
  pending: string;
  lifetime: string;
  /** The withdrawal-request form. */
  withdrawTitle: string;
  withdrawSubtitle: string;
  /** Shown in place of the form when the viewer may not withdraw. */
  withdrawUnavailable: string;
  amountLabel: string;
  amountPlaceholder: string;
  methodLabel: string;
  methodLabels: Record<PayoutMethod, string>;
  accountLabel: string;
  accountPlaceholder: string;
  submitRequest: string;
  submitting: string;
  requestSuccessToast: string;
  requestErrorToast: string;
  invalidAmount: string;
  invalidAccount: string;
  /** The payout request list (a scholar's own; an administrator's full queue with decision controls). */
  requestsTitle: string;
  emptyRequests: string;
  statusLabels: Record<PayoutStatus, string>;
  decideApprove: string;
  decidePaid: string;
  decideReject: string;
  decideSuccessToast: string;
  decideErrorToast: string;
  /** The settlement ledger. */
  ledgerTitle: string;
  searchPlaceholder: string;
  filterAll: string;
  filterSettled: string;
  filterPending: string;
  emptyLedger: string;
};

export type ScholarOsPermissionsLabels = {
  eyebrow: string;
  title: string;
  lead: string;
  rolesTitle: string;
  sessionsTitle: string;
  sessionsCountTemplate: string;
  manageSecurity: string;
  verificationTitle: string;
  verificationNone: string;
  openVerification: string;
  openAdmin: string;
  matrixTitle: string;
  colCapability: string;
  colLearner: string;
  colScholar: string;
  colAdmin: string;
};
