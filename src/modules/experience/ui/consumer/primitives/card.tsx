import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";

/**
 * The poster tile — one link wrapping the cover, an optional corner badge, an optional corner
 * action, an optional rank numeral (Netflix's "Trending Now"), the title, one meta line, and either
 * a resume bar (`progress`) or a fallback label.
 *
 * `progress` and `fallbackLabel` are mutually exclusive by construction: when a runtime is known the
 * card draws the bar and no label; when it is not, it draws the label and no bar. `/home`'s Continue
 * Watching test pins both halves, so keep the bar the only inline-`width` element in the card.
 */
export function PosterCard({
  href,
  onSelect,
  title,
  imageSrc,
  imageAlt,
  eyebrow,
  meta,
  rank,
  progress,
  fallbackLabel,
  action,
  className = "",
}: {
  /** The navigation target. Required unless `onSelect` is given. */
  href?: string;
  /**
   * Opens an in-page preview instead of navigating. When set, the tile renders as a button rather
   * than a link, so a signed-out shelf can show a title preview before the visitor commits to the
   * player (the Netflix landing behaviour).
   */
  onSelect?: () => void;
  title: string;
  imageSrc: string;
  imageAlt?: string;
  eyebrow?: string;
  meta?: string;
  /** 1-based shelf position; renders the large overlaid rank numeral when defined. */
  rank?: number;
  /** Resume position, 0-100. Renders the bar when defined. */
  progress?: number;
  /** Shown when `progress` is undefined — the "Resume" affordance for items with no known runtime. */
  fallbackLabel?: string;
  action?: ReactNode;
  className?: string;
}) {
  const hasProgress = typeof progress === "number";

  const shellClass =
    `group relative block text-left rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${className}`.trim();

  const body = (
    <>
      <div className="relative aspect-video w-full overflow-hidden rounded-xl bg-black/40">
        <Image
          src={imageSrc}
          alt={imageAlt ?? title}
          width={640}
          height={360}
          sizes="(max-width: 640px) 82vw, (max-width: 1280px) 46vw, 25vw"
          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
        />
        {eyebrow ? (
          <span className="absolute left-2.5 top-2.5 rounded bg-black/75 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white backdrop-blur-sm">
            {eyebrow}
          </span>
        ) : null}
        {action ? <div className="absolute right-2.5 top-2.5">{action}</div> : null}
        {typeof rank === "number" ? (
          /* Netflix's "Trending Now" numeral: a large hollow (outlined) digit sitting over the
             bottom-left of the cover, so the shelf reads as a ranked Top-10 list. */
          <span
            aria-hidden
            className="pointer-events-none absolute bottom-0 left-1.5 font-headline text-6xl font-black leading-none text-transparent [-webkit-text-stroke:3px_rgba(255,255,255,0.92)] [filter:drop-shadow(0_2px_4px_rgba(0,0,0,0.85))] sm:text-7xl"
          >
            {rank}
          </span>
        ) : null}
      </div>

      <div className="space-y-1.5 pt-3">
        <h3 className="font-headline text-sm font-bold leading-snug text-on-surface transition-colors group-hover:text-primary">
          {title}
        </h3>
        {meta ? <p className="truncate text-[11px] font-semibold text-primary">{meta}</p> : null}
        {hasProgress ? (
          <div className="mt-2 h-1 overflow-hidden rounded-full bg-white/15">
            <div className="h-full rounded-full bg-primary" style={{ width: `${progress}%` }} />
          </div>
        ) : fallbackLabel ? (
          <p className="mt-1.5 text-[11px] font-bold text-primary">{fallbackLabel}</p>
        ) : null}
      </div>
    </>
  );

  if (onSelect) {
    return (
      <button type="button" onClick={onSelect} aria-label={`Preview ${title}`} className={shellClass}>
        {body}
      </button>
    );
  }

  return (
    <Link href={href ?? "#"} className={shellClass}>
      {body}
    </Link>
  );
}
