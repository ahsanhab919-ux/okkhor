import { t, type Locale, type MessageKey } from "@/src/modules/experience/i18n";
import type { ScholarOsAnalyticsLabels, ScholarOsScreen } from "@/src/modules/experience/ui/scholar-os";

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
    kpi: {
      watchTime: t(locale, "shell.scholarOs.analytics.kpi.watchTime"),
      completionRate: t(locale, "shell.scholarOs.analytics.kpi.completionRate"),
      churnRate: t(locale, "shell.scholarOs.analytics.kpi.churnRate"),
      activeEngagement: t(locale, "shell.scholarOs.analytics.kpi.activeEngagement"),
    },
    trends: {
      title: t(locale, "shell.scholarOs.analytics.trends.title"),
      subtitleTemplate: t(locale, "shell.scholarOs.analytics.trends.subtitle"),
      views: t(locale, "shell.scholarOs.analytics.trends.views"),
      completions: t(locale, "shell.scholarOs.analytics.trends.completions"),
    },
    heatmap: {
      title: t(locale, "shell.scholarOs.analytics.heatmap.title"),
      subtitle: t(locale, "shell.scholarOs.analytics.heatmap.subtitle"),
      growthWord: t(locale, "shell.scholarOs.analytics.heatmap.growthWord"),
      manuscriptsWord: t(locale, "shell.scholarOs.analytics.heatmap.manuscriptsWord"),
      indexWord: t(locale, "shell.scholarOs.analytics.heatmap.indexWord"),
      explore: t(locale, "shell.scholarOs.analytics.heatmap.explore"),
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
      impressions: t(locale, "shell.scholarOs.analytics.funnel.stage.impressions"),
      opened: t(locale, "shell.scholarOs.analytics.funnel.stage.opened"),
      deepReading: t(locale, "shell.scholarOs.analytics.funnel.stage.deepReading"),
      download: t(locale, "shell.scholarOs.analytics.funnel.stage.download"),
    },
    vitality: {
      title: t(locale, "shell.scholarOs.analytics.vitality.title"),
      subtitle: t(locale, "shell.scholarOs.analytics.vitality.subtitle"),
      uptime: t(locale, "shell.scholarOs.analytics.vitality.uptime"),
      latency: t(locale, "shell.scholarOs.analytics.vitality.latency"),
      errorRate: t(locale, "shell.scholarOs.analytics.vitality.errorRate"),
    },
    topics: {
      ai: t(locale, "shell.scholarOs.analytics.topic.ai"),
      linguistics: t(locale, "shell.scholarOs.analytics.topic.linguistics"),
      economics: t(locale, "shell.scholarOs.analytics.topic.economics"),
    },
  };
}
