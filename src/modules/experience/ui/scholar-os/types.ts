/**
 * The Scholar OS shell's shared vocabulary: the okhor-new `ScholarOsShell` screens plus the
 * serializable props the composition root (`app/(okhor)/scholar-os/layout.tsx`) hands the client
 * island. Every field is a plain value, so no catalog or session object crosses the boundary
 * (`ADR-002`).
 */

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

/** The trending-topic ids the Analytics heatmap keys its localized names by. */
export type ScholarOsAnalyticsTopicId = "ai" | "linguistics" | "economics";

/**
 * The Analytics screen's copy, resolved in the active locale at the composition root. Every value is
 * a plain string (or a record of plain strings), so the catalog never reaches the client (`ADR-002`);
 * the two `…Template` fields carry a `{range}` placeholder the island fills with the active preset.
 */
export type ScholarOsAnalyticsLabels = {
  eyebrow: string;
  title: string;
  lead: string;
  rangeLabels: Record<ScholarOsAnalyticsRange, string>;
  exportReport: string;
  exportedToastTemplate: string;
  kpi: {
    watchTime: string;
    completionRate: string;
    churnRate: string;
    activeEngagement: string;
  };
  trends: {
    title: string;
    subtitleTemplate: string;
    views: string;
    completions: string;
  };
  heatmap: {
    title: string;
    subtitle: string;
    growthWord: string;
    manuscriptsWord: string;
    indexWord: string;
    explore: string;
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
    impressions: string;
    opened: string;
    deepReading: string;
    download: string;
  };
  vitality: {
    title: string;
    subtitle: string;
    uptime: string;
    latency: string;
    errorRate: string;
  };
  topics: Record<ScholarOsAnalyticsTopicId, string>;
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
  };
};

/**
 * One range preset's live watch rollup, resolved at the composition root from member watch
 * telemetry. These are the values that back the KPI cards and the engagement chart once the
 * `watch-progress` repository is wired; a range is absent when no telemetry source is configured.
 */
export type ScholarOsAnalyticsRangeMetrics = {
  /** Total watched seconds across the window. */
  watchTimeSeconds: number;
  /** How many progress records fall in the window, so the island can tell "no data" from "0%". */
  totalRecords: number;
  /** One-decimal share of progressed titles that reached completion; 0 when there are no records. */
  completionRate: number;
  /** Distinct members with at least one watched title in the window. */
  activeUsers: number;
  /** The engagement series, one entry per bucket, oldest first. */
  series: { bucket: string; records: number; completions: number }[];
};

/** One weekly return-rate cohort row, resolved from member watch telemetry. */
export type ScholarOsAnalyticsCohort = {
  weekStart: string;
  users: number;
  retention: [number, number, number, number];
};

/** Live archive metrics passed from the server composition root into Analytics. */
export type ScholarOsAnalyticsLiveMetrics = {
  publishedCount: number;
  inReviewCount: number;
  draftCount: number;
  threadCount: number;
  sessionCount: number;
  topTags: { tag: string; count: number }[];
  /** Live watch rollups per range preset; absent when no telemetry repository is wired. */
  ranges?: Record<ScholarOsAnalyticsRange, ScholarOsAnalyticsRangeMetrics>;
  /** Live weekly retention cohorts, newest first; absent when no telemetry repository is wired. */
  cohorts?: ScholarOsAnalyticsCohort[];
};

/** Serializable manuscript row handed to the Repository client island. */
export type ScholarOsRepositoryItem = {
  id: string;
  title: string;
  status: "draft" | "submitted" | "under_review" | "published" | "changes_requested";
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
  payoutRailTitle: string;
  payoutRailPreview: string;
  payoutRailNotice: string;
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
