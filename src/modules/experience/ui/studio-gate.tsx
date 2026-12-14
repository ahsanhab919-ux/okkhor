import Link from "next/link";

import { t, type Locale } from "@/src/modules/experience/i18n";

type StudioGateCardProps = {
  locale: Locale;
  /**
   * Whether a signed-in member is viewing: a signed-in non-author sees the scholar note, a guest sees
   * the sign-in note.
   */
  signedIn: boolean;
};

/**
 * The `/studio` access-denied card. The studio layout renders it for a non-author or guest; the
 * authoring screens render the same card as a defensive fallback (e.g. a client-side navigation after
 * a role is revoked). Extracted so the layout and the screens speak with identical, localized copy.
 */
export function StudioGateCard({ locale, signedIn }: StudioGateCardProps) {
  return (
    <div className="okhor-shell min-h-screen bg-surface text-on-surface flex items-center justify-center p-6">
      <section
        role="alert"
        className="max-w-lg w-full p-8 rounded-2xl bg-surface-container border border-outline-variant/25 shadow-xl space-y-4"
      >
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-primary/15 text-primary text-[11px] font-bold uppercase tracking-wider">
          <span className="material-symbols-outlined text-sm">lock</span>
          {t(locale, "layout.restricted.eyebrow")}
        </span>
        <h1 className="font-headline text-2xl font-extrabold text-on-surface">
          {t(locale, "layout.studioGate.title")}
        </h1>
        <p className="text-sm text-on-surface-variant leading-relaxed">
          {signedIn
            ? t(locale, "layout.studioGate.scholarNote")
            : t(locale, "layout.studioGate.signInNote")}
        </p>
        <div className="flex flex-wrap items-center gap-3 pt-2">
          {signedIn ? (
            <Link
              href="/"
              className="px-4 py-2.5 rounded-xl bg-surface-container-high border border-outline-variant/25 text-xs font-bold text-on-surface"
            >
              {t(locale, "shell.scholarOs.gate.back")}
            </Link>
          ) : (
            <Link
              href={`/auth?next=${encodeURIComponent("/studio")}`}
              className="px-4 py-2.5 rounded-xl bg-gradient-to-br from-primary-container to-primary text-on-primary-container text-xs font-bold shadow-md shadow-primary/15"
            >
              {t(locale, "chrome.signIn")}
            </Link>
          )}
        </div>
      </section>
    </div>
  );
}
