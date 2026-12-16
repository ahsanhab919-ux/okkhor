import type { CSSProperties, ReactNode } from "react";

/**
 * The immersive canvas — the literal black-and-blue treatment proven on `/auth`
 * (`src/modules/identity/ui/auth-canvas.tsx`), lifted into the consumer UI module so every
 * immersive surface (landing, home, title detail, player, plan, membership, welcome) shares it.
 *
 * The local overrides repoint the Okkhor primary roles at the Netflix blue for this subtree only.
 * `app/theme.css` is not touched, so the token family stays single-sourced.
 */
export const IMMERSIVE_PRIMARY_OVERRIDES = {
  "--okkhor-primary": "#3b82f6",
  "--okkhor-primary-container": "#1d4ed8",
  "--okkhor-on-primary": "#ffffff",
} as unknown as CSSProperties;

export function ImmersiveSurface({
  backdrop,
  children,
  className = "",
}: {
  /** Absolutely-positioned poster wall / bloom layer, supplied by the caller. */
  backdrop?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`okhor-shell dark relative isolate flex w-full flex-col overflow-hidden bg-black text-on-surface ${className}`.trim()}
      style={IMMERSIVE_PRIMARY_OVERRIDES}
    >
      {backdrop}
      <div className="relative z-10 flex w-full flex-1 flex-col">{children}</div>
    </div>
  );
}
