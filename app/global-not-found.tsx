import type { Metadata } from "next";
import { headers } from "next/headers";

import {
  CONTEXT7_ASK_META_NAME,
  CONTEXT7_ASK_SITE_KEY,
} from "@/src/modules/platform/domain/context7-ask";
import {
  DEFAULT_LOCALE,
  isLocale,
  LOCALE_REQUEST_HEADER,
} from "@/src/modules/platform/domain/locale";
import { CONTEXT7_ASK_HIDDEN_STYLE, Context7AskNote } from "@/src/shared/context7-ask-note";

/**
 * The global 404 (`cacheable-public-surface.md` §7.1). With two root layouts there is no single
 * `app/not-found.tsx` boundary above every route, so the unmatched-path case is handled here.
 * Enabling `experimental.globalNotFound` in `next.config.ts` is what makes this file the boundary;
 * without it the build has no root layout for `/_not-found` and fails.
 *
 * Next bypasses the app's normal rendering for this document, so it imports no app-local Tailwind
 * pipeline and no i18n catalog — only the import-free Context7 constants. It sits outside
 * `[locale]` and so resolves no path locale; the active locale arrives on the forwarded request
 * header the edge sets (`requestContextFilter`, `LOCALE_REQUEST_HEADER`), which keeps the copy
 * English but makes `lang` correct for a `/bn/*` miss (`frontend-audit` Q2). The document title is
 * emitted from markup — Next does not apply the exported `metadata` to this boundary, which is why
 * the served document previously carried no `<title>` — and the body is a `<main>` landmark, so the
 * boundary carries both an accessible name and a landmark like every other surface (`frontend-audit`
 * F3).
 */
export const metadata: Metadata = {
  title: "Page not found · Okkhor",
  description: "The page you are looking for does not exist or has moved.",
  // Context7 Ask verification (`context7-ask.ts`): the 404 is still a page, so it carries the tag.
  other: { [CONTEXT7_ASK_META_NAME]: CONTEXT7_ASK_SITE_KEY },
};

export default async function GlobalNotFound() {
  const requestedLocale = (await headers()).get(LOCALE_REQUEST_HEADER);
  const locale = isLocale(requestedLocale) ? requestedLocale : DEFAULT_LOCALE;

  return (
    // `<html>` is outside the app's control: a browser extension (the IDE webview adds
    // `data-trae-theme`) can mutate its attributes before React hydrates, and React never patches an
    // attribute mismatch on `<html>`. `suppressHydrationWarning` is the documented escape hatch for
    // exactly that pattern (`frontend-audit` F1) — the same reason the two root layouts suppress it.
    <html lang={locale} suppressHydrationWarning>
      <head>
        {/* The exported `metadata` is not applied to this boundary, so the title is emitted here. */}
        <title>Page not found · Okkhor</title>
      </head>
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#0f172a",
          color: "#e2e8f0",
          fontFamily: "system-ui, sans-serif",
          padding: "1.5rem",
        }}
      >
        {/* Context7 Ask: the hidden, server-rendered note at the top of <body> (`context7-ask.ts`). */}
        <Context7AskNote style={CONTEXT7_ASK_HIDDEN_STYLE} />
        <main style={{ textAlign: "center", maxWidth: 420 }}>
          <p
            style={{
              letterSpacing: "0.2em",
              fontSize: 12,
              textTransform: "uppercase",
              color: "#94a3b8",
            }}
          >
            Okkhor
          </p>
          <h1 style={{ fontSize: 28, fontWeight: 800, margin: "0.5rem 0" }}>Page not found</h1>
          <p style={{ color: "#cbd5e1", marginBottom: "1.5rem" }}>
            The page you are looking for does not exist or has moved.
          </p>
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- This boundary renders its own full document outside the app-router tree, so a plain anchor is intentional here rather than next/link. */}
          <a href="/archive" style={{ color: "#93c5fd", fontWeight: 700 }}>
            Browse the archive
          </a>
        </main>
      </body>
    </html>
  );
}
