import { t } from "@/src/modules/experience/i18n";
import type { ScholarOsScreen } from "@/src/modules/experience/ui/scholar-os";

import { getLocale } from "../../i18n";

import { SCREEN_LABEL_KEYS } from "./scholar-os-copy";

/**
 * The interim rendering for a workspace screen that has not been ported yet (`ADR-010` rollout step
 * 5: the shell lands first, then screens migrate one by one). It renders inside the shell so every
 * nav affordance resolves to a real route; each ported screen replaces its placeholder in its own
 * slice. The screen title and copy resolve in the active locale at the composition root, so the
 * catalog never reaches the client (`ADR-002`).
 */
export async function ScholarOsScreenPlaceholder({ screen }: { screen: ScholarOsScreen }) {
  const locale = await getLocale();

  return (
    <section className="flex flex-col gap-3">
      <p className="text-[10px] font-bold uppercase tracking-widest text-primary">
        {t(locale, "shell.scholarOs.brand")}
      </p>
      <h1 className="font-headline text-2xl sm:text-3xl font-extrabold tracking-tight text-on-surface">
        {t(locale, SCREEN_LABEL_KEYS[screen])}
      </h1>
      <div className="mt-2 rounded-2xl border border-outline-variant/20 bg-surface-container p-6">
        <p className="max-w-prose text-sm leading-relaxed text-on-surface-variant">
          {t(locale, "shell.scholarOs.screenPending")}
        </p>
      </div>
    </section>
  );
}
