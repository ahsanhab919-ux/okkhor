import type { MessageKey } from "@/src/modules/experience/i18n";
import type { ScholarOsScreen } from "@/src/modules/experience/ui/scholar-os";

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
