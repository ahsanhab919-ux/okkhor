import type { ReactNode } from "react";

import { t } from "@/src/modules/experience/i18n";
import { buildAccountMenuLabels, buildShellLabels } from "@/src/modules/experience/localize";
import { OkkhorConsumerShell } from "@/src/modules/experience/ui/consumer";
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
  children,
}: {
  locale: Locale;
  children: ReactNode;
}) {
  return (
    <OkkhorConsumerShell
      labels={buildShellLabels(locale)}
      accountMenuLabels={buildAccountMenuLabels(locale)}
      planLabels={{
        member: t(locale, "account.menu.planMember"),
        free: t(locale, "account.menu.planFree"),
      }}
    >
      {children}
    </OkkhorConsumerShell>
  );
}
