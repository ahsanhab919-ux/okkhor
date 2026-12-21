import Link from "next/link";
import type { ReactNode } from "react";

/**
 * The title shelf — a labelled horizontal rail. It renders one `section` containing an `h2` shelf
 * heading, an optional "view all" link, and a snap-scrolling track of caller-supplied cards. The
 * heading-inside-section contract is what `/home`'s Continue Watching test pins.
 */
export function TitleRail({
  title,
  titleHref,
  titleHrefLabel,
  children,
  className = "",
}: {
  title: string;
  titleHref?: string;
  titleHrefLabel?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`mb-8 ${className}`.trim()}>
      <div className="mb-4 flex items-center justify-between gap-4">
        <h2 className="font-headline text-lg font-bold text-on-surface sm:text-2xl sm:font-extrabold">{title}</h2>
        {titleHref && titleHrefLabel ? (
          <Link href={titleHref} className="text-xs font-bold text-primary hover:underline">
            {titleHrefLabel}
          </Link>
        ) : null}
      </div>
      <div className="no-scrollbar flex snap-x snap-mandatory gap-4 overflow-x-auto scroll-smooth pb-1">
        {children}
      </div>
    </section>
  );
}
