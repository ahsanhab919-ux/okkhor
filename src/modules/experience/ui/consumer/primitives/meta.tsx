import type { ReactNode } from "react";

const BADGE_TONES = {
  neutral: "bg-black/75 text-white backdrop-blur-sm",
  primary: "bg-primary text-on-primary",
  accent: "border border-white/20 bg-white/10 text-on-surface",
} as const;

/** A small status pill — Top 10 / New / Field note / access level. */
export function Badge({
  children,
  tone = "neutral",
  className = "",
}: {
  children: ReactNode;
  tone?: keyof typeof BADGE_TONES;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center rounded px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${BADGE_TONES[tone]} ${className}`.trim()}
    >
      {children}
    </span>
  );
}

/**
 * Type · length · year · access, on one line. Blank and whitespace-only attributes are dropped, so a
 * monograph without a published episode simply shows fewer separators rather than an empty slot.
 */
export function MetadataRow({
  items,
  className = "",
}: {
  items: Array<string | null | undefined>;
  className?: string;
}) {
  const parts = items.filter((value): value is string => Boolean(value && value.trim()));
  if (parts.length === 0) return null;

  return (
    <p
      className={`flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-on-surface-variant ${className}`.trim()}
    >
      {parts.map((part, index) => (
        <span key={`${part}-${index}`} className="flex items-center gap-2">
          {index > 0 ? (
            <span aria-hidden="true" className="text-outline">
              ·
            </span>
          ) : null}
          {part}
        </span>
      ))}
    </p>
  );
}
