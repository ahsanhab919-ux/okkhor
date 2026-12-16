import type { CSSProperties, ReactNode } from "react";

/**
 * The immersive canvas — the literal black-and-blue treatment proven on `/auth`, lifted into the
 * consumer UI module so every immersive surface shares it.
 *
 * `palette="immersive"` (the default) is exactly today's look: the black field plus the local
 * override that repoints the Okkhor primary roles at the Netflix blue for this subtree only, so
 * `/` and the reading surfaces are untouched and `app/theme.css` stays single-sourced.
 *
 * `palette="product"` is the Disney+ field: it paints `bg-surface` and carries **no** override, so
 * the surface inherits the Disney+ dark tokens from `app/theme.css`. The account surfaces and the
 * onboarding sequence opt into it (design §3.3, decision 4).
 */
export type ImmersivePalette = "immersive" | "product";

export const IMMERSIVE_PRIMARY_OVERRIDES = {
  "--okkhor-primary": "#3b82f6",
  "--okkhor-primary-container": "#1d4ed8",
  "--okkhor-on-primary": "#ffffff",
} as unknown as CSSProperties;

export function ImmersiveSurface({
  backdrop,
  children,
  className = "",
  palette = "immersive",
}: {
  /** Absolutely-positioned poster wall / bloom layer, supplied by the caller. */
  backdrop?: ReactNode;
  children: ReactNode;
  className?: string;
  palette?: ImmersivePalette;
}) {
  const isProduct = palette === "product";

  return (
    <div
      className={`okhor-shell dark relative isolate flex w-full flex-col overflow-hidden ${
        isProduct ? "bg-surface" : "bg-black"
      } text-on-surface ${className}`.trim()}
      style={isProduct ? undefined : IMMERSIVE_PRIMARY_OVERRIDES}
    >
      {backdrop}
      <div className="relative z-10 flex w-full flex-1 flex-col">{children}</div>
    </div>
  );
}
