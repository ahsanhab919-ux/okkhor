import type { ReactNode } from "react";

/**
 * Route / scene enter transition (G6).
 *
 * A `template.tsx` (unlike `layout.tsx`) is remounted on every navigation inside the route group,
 * so the `.okhor-route-enter` animation replays on each screen change. It is opacity-only: a
 * transform on this wrapper would create a containing block and detach the player's
 * `position: fixed` overlays from the viewport. Timing and easing come from the motion tokens.
 */
export default function OkhorTemplate({ children }: { children: ReactNode }) {
  return <div className="okhor-route-enter">{children}</div>;
}
