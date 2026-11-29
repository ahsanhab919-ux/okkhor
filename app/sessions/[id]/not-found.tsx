import Link from "next/link";
import React from "react";

import { t } from "@/src/modules/experience/i18n";

import { getLocale } from "../../i18n";

export default async function SessionNotFound() {
  const locale = await getLocale();

  return (
    <section className="content-band">
      <div className="section-heading">
        <div>
          <p className="eyebrow eyebrow--blue">{t(locale, "library.sessionNotFound.eyebrow")}</p>
          <h1>{t(locale, "library.sessionNotFound.title")}</h1>
        </div>
        <p>{t(locale, "library.sessionNotFound.lead")}</p>
      </div>

      <Link className="inline-link inline-link--featured" href="/sessions">
        {t(locale, "library.session.back")}
      </Link>
    </section>
  );
}
