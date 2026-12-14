import type { ReactNode } from "react";

/**
 * The page hero. `immersive` is the poster-led, full-bleed treatment for the black canvas surfaces;
 * `dense` is the compressed band that replaces ad-hoc page headers on the Okkhor-token surfaces.
 * Both render exactly one `h1`, so every page keeps a single document headline.
 */
export function HeroFrame({
  variant = "dense",
  eyebrow,
  title,
  lead,
  actions,
  backdrop,
  className = "",
}: {
  variant?: "immersive" | "dense";
  eyebrow: string;
  title: string;
  lead?: string;
  actions?: ReactNode;
  backdrop?: ReactNode;
  className?: string;
}) {
  if (variant === "immersive") {
    return (
      <section className={`relative isolate w-full overflow-hidden ${className}`.trim()}>
        {backdrop}
        <div className="relative z-10 mx-auto w-full max-w-[1188px] px-6 py-20 sm:py-28 lg:px-12">
          <p className="text-xs font-bold uppercase tracking-[0.28em] text-primary">{eyebrow}</p>
          <h1 className="mt-4 font-headline text-4xl font-extrabold leading-[1.05] tracking-tight sm:text-6xl lg:text-7xl">
            {title}
          </h1>
          {lead ? (
            <p className="mt-5 max-w-2xl text-base text-on-surface-variant sm:text-lg">{lead}</p>
          ) : null}
          {actions ? <div className="mt-8 flex flex-wrap items-center gap-3">{actions}</div> : null}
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
        {actions ? <div className="mt-3 flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
    </section>
  );
}
