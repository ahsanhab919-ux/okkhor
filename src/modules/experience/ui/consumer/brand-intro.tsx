"use client";

import { useEffect, useState } from "react";

/**
 * The deliberate beat the sting holds before it may fade (`D3`, §4.2). It is the only hard-coded
 * duration in the brand layer; tune it after real `brand_intro_shown` telemetry (spec §9).
 */
export const INTRO_MIN_BEAT_MS = 1200;

/** Matches `--okkhor-motion-duration-slow`, the fade the scrim uses. */
const INTRO_FADE_MS = 320;

type BrandIntroProps = {
  /** True once the video has fired `canplay`. */
  ready: boolean;
  /** When set, the beat is skipped and the static lockup is shown (`D6`). */
  reducedMotion: boolean;
  /** Screen-reader label; the surface is `aria-hidden`, so this is a courtesy alt only. */
  alt: string;
};

/**
 * The load-time brand sting (`D3`, §4.2): a lockup over the poster that yields only once `canplay`
 * has fired **and** the beat has elapsed. It never gates playback, never takes pointer events, and
 * is `aria-hidden` (`D8`); a failure elsewhere replaces the player before it can mask an error.
 */
export function BrandIntro({ ready, reducedMotion, alt }: BrandIntroProps) {
  const [beatElapsed, setBeatElapsed] = useState(reducedMotion);
  const [gone, setGone] = useState(false);
  const dismissing = ready && beatElapsed;

  useEffect(() => {
    if (reducedMotion) {
      // No beat under reduced motion: the lockup is already the static one, so it may dismiss the
      // moment `canplay` fires. Set on mount and, because the flag settles after hydration, again
      // when it flips.
      setBeatElapsed(true);

      return;
    }

    const timer = setTimeout(() => setBeatElapsed(true), INTRO_MIN_BEAT_MS);

    return () => clearTimeout(timer);
  }, [reducedMotion]);

  useEffect(() => {
    if (!dismissing) {
      return;
    }

    const timer = setTimeout(() => setGone(true), reducedMotion ? 0 : INTRO_FADE_MS);

    return () => clearTimeout(timer);
  }, [dismissing, reducedMotion]);

  if (gone) {
    return null;
  }

  return (
    <div className="okkhor-brand-intro" data-dismissed={dismissing} aria-hidden="true">
      <div className="okkhor-brand-intro__lockup">
        {reducedMotion ? (
          /* eslint-disable-next-line @next/next/no-img-element -- decorative brand SVG */
          <img
            src="/brand/okkhor-loader-static.svg"
            alt={alt}
            className="okkhor-brand-intro-lockup"
          />
        ) : (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element -- decorative brand SVG */}
            <img
              src="/brand/okkhor-mark-reverse.svg"
              alt=""
              className="okkhor-brand-intro__mark"
            />
            {/* eslint-disable-next-line @next/next/no-img-element -- decorative brand SVG */}
            <img
              src="/brand/okkhor-wordmark.svg"
              alt={alt}
              className="okkhor-brand-intro__wordmark"
            />
          </>
        )}
      </div>
    </div>
  );
}
