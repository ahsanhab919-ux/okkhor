import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";

/**
 * The poster tile — one link wrapping the cover, an optional corner badge, an optional corner
 * action, the title, one meta line, and either a resume bar (`progress`) or a fallback label.
 *
 * `progress` and `fallbackLabel` are mutually exclusive by construction: when a runtime is known the
 * card draws the bar and no label; when it is not, it draws the label and no bar. `/home`'s Continue
 * Watching test pins both halves, so keep the bar the only inline-`width` element in the card.
 */
export function PosterCard({
  href,
  title,
  imageSrc,
  imageAlt,
  eyebrow,
  meta,
  progress,
  fallbackLabel,
  action,
  className = "",
}: {
  href: string;
  title: string;
  imageSrc: string;
  imageAlt?: string;
  eyebrow?: string;
  meta?: string;
  /** Resume position, 0-100. Renders the bar when defined. */
  progress?: number;
  /** Shown when `progress` is undefined — the "Resume" affordance for items with no known runtime. */
  fallbackLabel?: string;
  action?: ReactNode;
  className?: string;
}) {
  const hasProgress = typeof progress === "number";

  return (
    <Link
      href={href}
      className={`group relative block overflow-hidden rounded-2xl border border-white/10 bg-white/5 transition-colors hover:border-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${className}`.trim()}
    >
      <div className="relative aspect-video w-full overflow-hidden bg-black/40">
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
      </div>

      <div className="space-y-1.5 p-4">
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
    </Link>
  );
}
