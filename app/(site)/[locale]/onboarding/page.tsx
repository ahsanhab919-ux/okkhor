import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { resolveSafeNextPath } from "@/src/modules/identity/domain/auth-navigation";
import { t } from "@/src/modules/experience/i18n";
import { buildOnboardingLabels } from "@/src/modules/experience/localize";
import { resolveResearchCover } from "@/src/modules/experience/ui/consumer";
import { OnboardingScreen } from "@/src/modules/experience/ui/consumer/onboarding";
import {
  ONBOARDING_PATH,
  ONBOARDING_STEPS,
  ONBOARDING_TASTE_LIMIT,
  resolveOnboardingStep,
} from "@/src/modules/experience/ui/consumer/onboarding/onboarding-steps";
import { listPublishedItems } from "@/src/modules/content/application/content-service";
import { listSavedItems } from "@/src/modules/library/application/library-service";
import { localizePath } from "@/src/modules/platform/domain/locale-path";

import { getLocaleFromParams } from "../../../i18n";
import { getSettingsViewer } from "../../../settings-session";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const locale = await getLocaleFromParams(params);

  return { title: `${t(locale, "account.onboarding.title")} · Okkhor` };
}

/**
 * The post-signup onboarding sequence (`/onboarding`). It sits **outside** `/account/*` on purpose,
 * so it inherits the bare site shell (no `AccountNav`, no Hub chrome) and reads as a full-bleed
 * first-run sequence rather than a settings tab.
 *
 * The route resolves its own actor from the access-token cookie and redirects an anonymous visitor
 * to sign-in carrying the whole locale-prefixed path, exactly like every other member page. The
 * `?step=` value is validated by `resolveOnboardingStep` (unknown → the first step, never a 500),
 * and `?next=` is sanitised by `resolveSafeNextPath` so the funnel can only ever forward an internal
 * path. No step reads a member id from the URL — identity is always the session's own.
 */
export default async function OnboardingPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ step?: string; next?: string }>;
}) {
  const { step: rawStep, next } = await searchParams;
  const locale = await getLocaleFromParams(params);
  const viewer = await getSettingsViewer();

  if (!viewer) {
    redirect(`/auth?next=${encodeURIComponent(localizePath(locale, ONBOARDING_PATH))}`);
  }

  const step = resolveOnboardingStep(rawStep);
  const finishHref = resolveSafeNextPath(next);
  const nextStep = ONBOARDING_STEPS[ONBOARDING_STEPS.indexOf(step) + 1] ?? null;
  const nextStepHref = nextStep
    ? localizePath(locale, `${ONBOARDING_PATH}?step=${nextStep}${next ? `&next=${encodeURIComponent(next)}` : ""}`)
    : finishHref;
  const progressLabel = t(locale, "account.onboarding.progress", {
    current: ONBOARDING_STEPS.indexOf(step) + 1,
    total: ONBOARDING_STEPS.length,
  });

  // Only the taste step reads content, so a language/profile visit issues no catalogue query.
  let tasteItems: { id: string; title: string; coverUrl: string }[] = [];
  let tasteSelected: string[] = [];

  if (step === "taste") {
    const actor = { id: viewer.user.id, roles: viewer.user.roles };
    const [page, saves] = await Promise.all([
      listPublishedItems({ limit: 24 }),
      listSavedItems(actor, { limit: 50 }),
    ]);

    tasteItems = page.items.map((item) => ({
      id: item.id,
      title: item.title,
      coverUrl: resolveResearchCover({ id: item.id, title: item.title, tags: item.tags }),
    }));
    tasteSelected = saves.map((row) => row.itemId);
  }

  return (
    <OnboardingScreen
      finishHref={finishHref}
      labels={buildOnboardingLabels(locale)}
      locale={locale}
      nextStepHref={nextStepHref}
      profileDefaults={{ displayName: viewer.user.displayName, bio: viewer.user.bio ?? "" }}
      progressLabel={progressLabel}
      step={step}
      tasteItems={tasteItems}
      tasteLimit={ONBOARDING_TASTE_LIMIT}
      tasteSelected={tasteSelected}
    />
  );
}
