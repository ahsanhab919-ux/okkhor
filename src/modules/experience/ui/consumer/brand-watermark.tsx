"use client";

/**
 * The persistent bottom-left brand watermark (`D4`, `D8`). Decorative and non-interactive: it is
 * `aria-hidden` and `pointer-events-none`, so it never intercepts a click or covers the captions or
 * the transport bar. `watch-player.tsx` suppresses it under the hero `compact` variant (`D10`).
 */
export function BrandWatermark() {
  return (
    <div className="okkhor-brand-watermark" aria-hidden="true">
      {/* The reverse mark reads on the dark picture; an SVG, so never routed through next/image. */}
      {/* eslint-disable-next-line @next/next/no-img-element -- decorative brand SVG */}
      <img src="/brand/okkhor-mark-reverse.svg" alt="" width={28} height={28} />
    </div>
  );
}
