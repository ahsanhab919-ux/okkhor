import type { ReactNode } from "react";

import { t } from "@/src/modules/experience/i18n";
import { buildAccountMenuLabels, buildShellLabels } from "@/src/modules/experience/localize";
import {
  OkkhorConsumerShell,
  type ShellPalette,
} from "@/src/modules/experience/ui/consumer/consumer-shell";
import type { Locale } from "@/src/modules/platform/domain/locale";

/**
 * Server composition wrapper for the Consumer Archive routes (`cacheable-public-surface.md` §7.3).
 *
 * It renders only locale-derived copy and the viewer island — never a per-request read — so every
 * page through it is byte-identical for a given (path, locale) pair and can be cached. The viewer
 * values moved into `<ViewerChrome/>`, which fetches its own state from `/api/viewer` (`ADR-012` 2c);
 * the theme is applied by the pre-paint script in `app/(site)/[locale]/layout.tsx`.
 */
export function ConsumerShellServer({
  locale,
  heroOverlay = false,
  palette = "light",
  children,
}: {
  locale: Locale;
  /**
   * Passed through to the shell's scroll-aware header: the marketing landing opts in so its bar is
   * transparent over the hero and solidifies on scroll; every other page keeps the solid bar.
   */
  heroOverlay?: boolean;
  /**
   * Passed through to the shell's page field: the account hub passes `"product"` so the whole hub —
   * bar, nav and content — renders as one flat Disney+ dark field.
   */
  palette?: ShellPalette;
  children: ReactNode;
}) {
  return (
    <OkkhorConsumerShell
      labels={buildShellLabels(locale)}
      accountMenuLabels={buildAccountMenuLabels(locale)}
      heroOverlay={heroOverlay}
      palette={palette}
      planLabels={{
        member: t(locale, "account.menu.planMember"),
        free: t(locale, "account.menu.planFree"),
        premium: t(locale, "chrome.goPremium"),
      }}
    >
      {children}
    </OkkhorConsumerShell>
  );
}
