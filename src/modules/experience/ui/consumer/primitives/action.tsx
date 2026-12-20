import Link from "next/link";
import type { ReactNode } from "react";

const PRIMARY_CLASS =
  "inline-flex items-center justify-center gap-2 rounded bg-primary px-5 py-2.5 text-sm font-bold text-on-primary transition-colors hover:bg-primary-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";

const SECONDARY_CLASS = {
  immersive:
    "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-white/40 bg-white/15 px-5 py-2.5 text-sm font-bold text-white backdrop-blur transition-colors hover:border-white/65 hover:bg-white/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70",
  dense:
    "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-outline-variant/40 bg-surface-container/60 px-5 py-2.5 text-sm font-bold text-on-surface transition-colors hover:border-primary/60 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
} as const;

/**
 * The one blue filled call to action a screen is allowed. The design contract is exactly one
 * `PrimaryAction` per screen; every other affordance is a `SecondaryAction`.
 */
export function PrimaryAction({
  href,
  children,
  className = "",
}: {
  href: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Link href={href} className={`${PRIMARY_CLASS} ${className}`.trim()}>
      {children}
    </Link>
  );
}

/** The glass (immersive) or outline (dense) counterpart to the primary action. */
export function SecondaryAction({
  href,
  variant = "dense",
  children,
  className = "",
}: {
  href: string;
  variant?: keyof typeof SECONDARY_CLASS;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Link href={href} className={`${SECONDARY_CLASS[variant]} ${className}`.trim()}>
      {children}
    </Link>
  );
}
