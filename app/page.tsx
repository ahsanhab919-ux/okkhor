import React from "react";
import Link from "next/link";

import { getChromeContext } from "@/app/i18n";
import { t } from "@/src/modules/experience/i18n";
import { localizeArchiveCards, localizeTrustHighlights } from "@/src/modules/experience/localize";
import { Icon, PublicTopNav } from "@/src/modules/experience/ui";

export default async function HomePage() {
  const { locale, labels, navItems } = await getChromeContext();
  const cards = localizeArchiveCards(locale);
  const trust = localizeTrustHighlights(locale);
  const featured = cards[0];

  return (
    <div className="marketing-shell">
      <PublicTopNav items={navItems} labels={labels} />

      <main className="page-shell page-shell--wide">
        <section className="cinematic-hero">
          <div className="cinematic-hero__backdrop" aria-hidden="true" />
          <div className="cinematic-hero__scrim" aria-hidden="true" />
          <div className="cinematic-hero__content">
            <div className="cinematic-hero__badges">
              <span className="chip chip--accent">{t(locale, "marketing.home.featuredBadge")}</span>
              <span className="chip chip--outline">{featured.episode}</span>
            </div>
            <h1 className="hero-title">
              {t(locale, "marketing.home.heroTitleLead")}
              <br />
              <span className="hero-title__accent">{t(locale, "marketing.home.heroTitleAccent")}</span>
            </h1>
            <p className="cinematic-hero__lead">{t(locale, "marketing.home.heroLead")}</p>
            <div className="hero-actions">
              <Link className="button button--light button--large" href="#archive">
                <Icon className="icon-sm" name="play" />
                {t(locale, "marketing.home.exploreArchive")}
              </Link>
              <Link className="button button--secondary button--large" href="/auth">
                <Icon className="icon-sm" name="spark" />
                {t(locale, "marketing.home.signInWithPhone")}
              </Link>
            </div>
            <div className="hero-trust-grid">
              {trust.map((highlight) => (
                <div key={highlight} className="trust-chip">
                  <Icon className="icon-sm" name="shield" />
                  <span>{highlight}</span>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="content-band" id="archive">
          <div className="section-heading">
            <div>
              <p className="eyebrow eyebrow--blue">{t(locale, "marketing.home.curatedEyebrow")}</p>
              <h2>{t(locale, "marketing.home.curatedTitle")}</h2>
            </div>
            <p>{t(locale, "marketing.home.curatedLead")}</p>
          </div>

          <div className="carousel-track">
            {cards.map((card) => (
              <article key={card.title} className="poster-card">
                <div
                  className="poster-card__visual"
                  style={{ background: card.accent }}
                  role="img"
                  aria-label={`${card.title} episode artwork`}
                >
                  <div className="poster-card__badges">
                    <span className="badge-solid">{card.episode}</span>
                    <span className="badge-outline">{t(locale, "marketing.home.researchBadge")}</span>
                  </div>
                  <div className="poster-card__overlay">
                    <p>{card.description}</p>
                  </div>
                </div>
                <div className="poster-card__body">
                  <h3>{card.title}</h3>
                  <p>{card.episode}</p>
                </div>
              </article>
            ))}
          </div>

          <Link className="inline-link inline-link--featured" href="/content">
            {t(locale, "marketing.home.browseArchive")}
            <Icon className="icon-sm" name="arrow-right" />
          </Link>
        </section>

        <section className="community-preview">
          <div className="community-preview__copy">
            <p className="eyebrow eyebrow--blue">{t(locale, "marketing.home.discourseEyebrow")}</p>
            <h2>{t(locale, "marketing.home.discourseTitle")}</h2>
            <p>{t(locale, "marketing.home.discourseLead")}</p>
          </div>
          <div className="community-preview__cards">
            <div className="mini-panel">
              <div className="mini-panel__header">
                <Icon className="icon-sm" name="community" />
                <strong>{t(locale, "marketing.home.trendingTitle")}</strong>
              </div>
              <p>{t(locale, "marketing.home.trendingBody")}</p>
            </div>
            <div className="mini-panel">
              <div className="mini-panel__header">
                <Icon className="icon-sm" name="book" />
                <strong>{t(locale, "marketing.home.notesTitle")}</strong>
              </div>
              <p>{t(locale, "marketing.home.notesBody")}</p>
            </div>
          </div>
        </section>

        <section className="footer-cta">
          <p className="eyebrow eyebrow--blue">{t(locale, "marketing.home.growthEyebrow")}</p>
          <h2>{t(locale, "marketing.home.growthTitle")}</h2>
          <p>{t(locale, "marketing.home.growthLead")}</p>
          <div className="hero-actions">
            <Link className="button button--primary button--large" href="/auth">
              {t(locale, "marketing.home.startJourney")}
            </Link>
            <Link className="button button--ghost button--large" href="/community">
              {t(locale, "marketing.home.talkToStrategist")}
            </Link>
          </div>
        </section>

        <footer className="marketing-footer">
          <div className="marketing-footer__links">
            <a href="#privacy">{t(locale, "marketing.home.footerPrivacy")}</a>
            <a href="#terms">{t(locale, "marketing.home.footerTerms")}</a>
            <a href="#ethics">{t(locale, "marketing.home.footerEthics")}</a>
            <a href="#support">{t(locale, "marketing.home.footerSupport")}</a>
          </div>
          <p>{t(locale, "marketing.home.copyright")}</p>
        </footer>
      </main>
    </div>
  );
}
