import Link from "next/link";

import { t } from "@/src/modules/experience/i18n";

import { getLocale } from "./i18n";

/**
 * The global 404 (`D7`). It is a **server** boundary rendered inside the root layout (which loads
 * `app/globals.css` alone), so it keeps the root's styling and resolves its copy per-request via
 * `getLocale()` + `t(locale, …)` (`ADR-002`).
 */
export default async function RootNotFound() {
  const locale = await getLocale();

  return (
    <main className="page-shell">
      <section className="panel">
        <p className="eyebrow">{t(locale, "failure.notFound.eyebrow")}</p>
        <h1>{t(locale, "failure.notFound.title")}</h1>
        <p className="lead">{t(locale, "failure.notFound.lead")}</p>
        <div className="hero-actions" style={{ marginTop: 20 }}>
          <Link className="button button--primary" href="/archive">
            {t(locale, "failure.notFound.watch")}
          </Link>
          <Link className="button button--ghost" href="/home">
            {t(locale, "failure.notFound.home")}
          </Link>
        </div>
      </section>
    </main>
  );
}
