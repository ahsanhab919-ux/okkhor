import type { ReactNode } from "react";

/**
 * The sticky product bar: brand lockup, primary nav, and the action cluster (search, bell, avatar).
 * Behaviour — keyboard shortcuts, the viewer fetch, the theme toggle — stays in the consumer shell;
 * this primitive owns only the shared markup, so the bar looks identical on every surface.
 */
export function ChromeBar({
  overlay = false,
  immersive = false,
  leading,
  brand,
  nav,
  actions,
  className = "",
}: {
  overlay?: boolean;
  /**
   * The bar sits on an immersive (black) surface, so its solid state is the dark scrim rather than
   * the theme surface — the marketing landing's scroll-aware bar (Netflix's black bar over the rows).
   */
  immersive?: boolean;
  leading?: ReactNode;
  brand: ReactNode;
  nav?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  const tone = overlay
    ? "border-b border-transparent bg-transparent"
    : immersive
      ? "border-b border-white/10 bg-black/85 shadow-sm backdrop-blur-md"
      : "border-b border-outline-variant/20 bg-surface/90 shadow-sm backdrop-blur-md";

  return (
    <header
      className={`sticky top-0 z-40 flex h-16 items-center justify-between gap-4 px-4 transition-colors duration-300 lg:px-8 ${tone} ${className}`.trim()}
    >
      <div className="flex min-w-0 items-center gap-3">
        {leading}
        {brand}
      </div>
      {nav ? <nav className="hidden items-center gap-1 lg:flex">{nav}</nav> : null}
      <div className="flex items-center gap-1.5">{actions}</div>
    </header>
  );
}
