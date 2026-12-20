import type { ReactNode } from "react";

/**
 * The page hero. `immersive` is the poster-led, full-bleed treatment for the black canvas surfaces;
 * `dense` is the compressed band that replaces ad-hoc page headers on the Okkhor-token surfaces.
 * Both render exactly one `h1`, so every page keeps a single document headline.
 */
export function HeroFrame({
  variant = "dense",
  align = "start",
  eyebrow,
  title,
  lead,
  prompt,
  actions,
  backdrop,
  className = "",
}: {
  variant?: "immersive" | "dense";
  /**
   * `immersive` only. `center` turns the hero into the Netflix-style billboard: the content column
   * is centred over a full-bleed backdrop (used by the marketing landing, whose poster wall carries
   * a darkened trough down its middle). `start` is the left-anchored editorial hero the other
   * immersive surfaces keep.
   */
  align?: "start" | "center";
  eyebrow: string;
  title: string;
  lead?: string;
  /**
   * The second hero line under the lead. On the centred billboard the lead carries the bold plan
   * statement and this carries the Netflix-style short call to action ("Ready to watch? Enter your
   * email…"), so the two read as tagline then prompt.
   */
  prompt?: string;
  actions?: ReactNode;
  backdrop?: ReactNode;
  className?: string;
}) {
  if (variant === "immersive") {
    const centered = align === "center";

    return (
      <section
        className={`relative isolate w-full overflow-hidden ${
          centered ? "flex min-h-[calc(100svh-4rem)] items-center" : ""
        } ${className}`.trim()}
      >
        {backdrop}
        <div
          className={`relative z-10 mx-auto w-full px-6 py-20 sm:py-28 lg:px-12 ${
            centered ? "max-w-3xl text-center" : "max-w-[1188px]"
          }`.trim()}
        >
          <p className="text-xs font-bold uppercase tracking-[0.28em] text-primary">{eyebrow}</p>
          {/* The centred billboard keeps Netflix's restrained billboard scale (a narrow column, a
              moderate 56–60px headline at weight 700); the left-anchored editorial hero keeps the
              larger, tighter display headline. */}
          <h1
            className={`mt-4 font-headline ${
              centered
                ? "text-[30px] font-bold leading-[1.18] sm:text-5xl sm:leading-[1.1] lg:text-6xl"
                : "text-[30px] font-extrabold leading-[1.12] tracking-tight sm:text-6xl sm:leading-[1.05] lg:text-7xl"
            }`}
          >
            {title}
          </h1>
          {lead ? (
            <p
              className={`mt-5 text-base sm:text-lg ${
                centered
                  ? "mx-auto max-w-2xl font-semibold text-on-surface"
                  : "max-w-2xl text-on-surface-variant"
              }`.trim()}
            >
              {lead}
            </p>
          ) : null}
          {prompt ? (
            <p
              className={`mt-4 text-sm text-on-surface sm:text-base ${
                centered ? "mx-auto max-w-2xl" : "max-w-2xl"
              }`.trim()}
            >
              {prompt}
            </p>
          ) : null}
          {actions ? (
            <div
              className={`mt-8 flex flex-wrap items-center gap-3 ${centered ? "justify-center" : ""}`.trim()}
            >
              {actions}
            </div>
          ) : null}
        </div>
      </section>
    );
  }

  return (
    <section className={`border-b border-outline-variant/25 ${className}`.trim()}>
      <div className="flex flex-col gap-1.5 px-1 py-6">
        <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-primary">{eyebrow}</p>
        <h1 className="font-headline text-2xl font-extrabold tracking-tight sm:text-3xl">{title}</h1>
        {lead ? <p className="max-w-2xl text-sm text-on-surface-variant">{lead}</p> : null}
        {prompt ? <p className="max-w-2xl text-sm text-on-surface">{prompt}</p> : null}
        {actions ? <div className="mt-3 flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
    </section>
  );
}
