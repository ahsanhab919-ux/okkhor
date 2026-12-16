"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * The shell's brand sting (`2026-12-05-auth-reset-ux-design.md` §7, D8–D13): a full-viewport overlay
 * that mirrors `video/episode-intro` scene 1 — mark → wordmark → tagline — over the sonic logo. It
 * plays on one of two moments, whichever comes first in a browser session:
 *
 *   1. **Post-sign-in** — a completed authentication. The trigger is a string contract with
 *      `identity` (see `identity/ui/signin-sting.ts`): a `CustomEvent` for soft navigation and a
 *      `sessionStorage` flag for hard navigation. `identity` never imports `experience`, so this
 *      component owns the listener.
 *   2. **App open** — the first page load of the session. This component owns the moment itself: the
 *      mount effect claims a once-per-session flag and plays. There is no external dispatcher, so the
 *      flag is private to this file, not a wire format.
 *
 * One overlay, one `<audio>`, one hold/fade timeline: the app-open moment is a second condition on
 * the same owner, never a second island, so the two can never stack. `begin()` only advances from
 * `idle`/`gone`, so a load that is both moments still plays exactly once.
 *
 * Deviations from the design's asset list, with cause (the design says it "mirrors
 * `video/episode-intro` scene 1", and the master is the authority):
 *   - the stage is the brand **paper** (`#f4f6fb`), not `--okkhor-surface-lowest`: the shipped
 *     wordmark SVGs are dark ink (`#0f172a`) and only read on paper, and the offline ident scene 1
 *     is paper-backed;
 *   - the mark is `okkhor-mark.svg` (blue), not `okkhor-mark-reverse.svg`, for the same reason;
 *   - the wordmark is `okkhor-wordmark.svg` (the standalone wordmark), so the mark beat is not
 *     repeated the way the composite `okkhor-lockup-horizontal.svg` would.
 */

/** Mirrors `SIGNIN_STING_EVENT` in `identity/ui/signin-sting.ts` (a documented wire format). */
const STING_EVENT = "okkhor:signin-sting";
/** Mirrors `SIGNIN_STING_FLAG` in `identity/ui/signin-sting.ts`. */
const STING_FLAG_KEY = "okkhor_signin_sting";
/**
 * The app-open moment's once-per-session dedup. Private to this file: unlike the sign-in flag, no
 * other module writes it, so it is not a wire format.
 */
const APP_OPEN_FLAG_KEY = "okkhor_app_open_sting";
/** Mirrors the settings workbench's mirror key; absent ⇒ sound on (`settings-workbench.tsx`). */
const BRAND_SOUND_KEY = "okkhor_brand_sound";

/** Hold before the overlay may dismiss — the length of the 1.60 s sonic-logo master. */
const STING_HOLD_MS = 1600;
/** The fade, matching `--okkhor-motion-duration-slow`. */
const STING_FADE_MS = 320;
/** Under reduced motion the still lockup is held only briefly, then leaves. */
const STING_REDUCED_HOLD_MS = 500;

type StingPhase = "idle" | "showing" | "fading" | "gone";

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/** Reads the `brandSound` mirror; an absent or unreadable key means "on". */
function readBrandSound(): boolean {
  try {
    return window.localStorage.getItem(BRAND_SOUND_KEY) !== "0";
  } catch {
    return true;
  }
}

export function BrandSignInSting({
  tagline,
  skipLabel,
}: {
  /** The brand tagline, resolved server-side and localized (`ADR-002`). */
  tagline: string;
  /** The label for the real, focusable dismiss control. */
  skipLabel: string;
}) {
  const [phase, setPhase] = useState<StingPhase>("idle");
  const [reducedMotion, setReducedMotion] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  /** Starts the sting unless one is already on screen; clears the hard-nav flag so it fires once. */
  const begin = useCallback(() => {
    try {
      window.sessionStorage.removeItem(STING_FLAG_KEY);
    } catch {
      // Unavailable storage only affects the hard-nav fallback, never the live event.
    }

    setReducedMotion(prefersReducedMotion());
    setPhase((current) => (current === "idle" || current === "gone" ? "showing" : current));
  }, []);

  useEffect(() => {
    // Moment 1 — post-sign-in (hard navigation): `identity` left the flag on the previous page.
    try {
      if (window.sessionStorage.getItem(STING_FLAG_KEY) === "1") {
        begin();
      }
    } catch {
      // No flag available; the live event still covers in-session navigation.
    }

    // Moment 2 — app open: the first load of this browser session. `begin()` is idempotent, so a
    // first load that is also a post-sign-in landing still plays one sting. If sessionStorage is
    // unreadable, skip the moment rather than replay it on every mount.
    try {
      if (window.sessionStorage.getItem(APP_OPEN_FLAG_KEY) !== "1") {
        window.sessionStorage.setItem(APP_OPEN_FLAG_KEY, "1");
        begin();
      }
    } catch {
      // Private-mode storage: no app-open sting, by design.
    }

    window.addEventListener(STING_EVENT, begin);

    return () => window.removeEventListener(STING_EVENT, begin);
  }, [begin]);

  const skip = useCallback(() => {
    setPhase((current) => (current === "showing" ? "fading" : current));
  }, []);

  // Hold, then fade. Reduced motion leaves on a shorter beat.
  useEffect(() => {
    if (phase !== "showing") {
      return;
    }

    const timer = window.setTimeout(
      () => setPhase("fading"),
      reducedMotion ? STING_REDUCED_HOLD_MS : STING_HOLD_MS,
    );

    return () => window.clearTimeout(timer);
  }, [phase, reducedMotion]);

  // Once faded out, unmount.
  useEffect(() => {
    if (phase !== "fading") {
      return;
    }

    const timer = window.setTimeout(() => setPhase("gone"), STING_FADE_MS);

    return () => window.clearTimeout(timer);
  }, [phase]);

  // Esc dismisses the sting, like the Skip control.
  useEffect(() => {
    if (phase !== "showing") {
      return;
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        skip();
      }
    };

    window.addEventListener("keydown", onKeyDown);

    return () => window.removeEventListener("keydown", onKeyDown);
  }, [phase, skip]);

  // The sonic logo: never under reduced motion, never when the member muted it, and never loud
  // enough to block the visuals — a rejected `play()` is swallowed (`D9`).
  useEffect(() => {
    if (phase !== "showing" || reducedMotion || !readBrandSound()) {
      return;
    }

    const audio = audioRef.current;

    if (!audio) {
      return;
    }

    try {
      audio.currentTime = 0;
    } catch {
      // Seeking before metadata is loaded is a no-op, not a failure.
    }

    const playback = audio.play();

    if (playback && typeof playback.catch === "function") {
      playback.catch(() => {
        // Autoplay was blocked or the file failed; the visuals carry the moment regardless.
      });
    }
  }, [phase, reducedMotion]);

  if (phase !== "showing" && phase !== "fading") {
    return null;
  }

  return (
    <>
      <div
        aria-hidden="true"
        className="okkhor-brand-sting"
        data-dismissed={phase === "fading"}
      >
        <div className="okkhor-brand-sting__stage">
          {/* eslint-disable-next-line @next/next/no-img-element -- decorative brand SVG */}
          <img
            alt=""
            className="okkhor-brand-sting__mark"
            src="/brand/okkhor-mark.svg"
          />
          {/* eslint-disable-next-line @next/next/no-img-element -- decorative brand SVG */}
          <img
            alt=""
            className="okkhor-brand-sting__wordmark"
            src="/brand/okkhor-wordmark.svg"
          />
          <p className="okkhor-brand-sting__tagline">{tagline}</p>
        </div>
        <audio preload="auto" aria-hidden="true" ref={audioRef}>
          <source src="/audio/okkhor-sonic-logo.m4a" type="audio/mp4" />
          <source src="/audio/okkhor-sonic-logo.wav" type="audio/wav" />
        </audio>
      </div>

      {/* A real, labelled, focusable control — outside the `aria-hidden` decorative layer. */}
      <button className="okkhor-brand-sting__skip" onClick={skip} type="button">
        {skipLabel}
      </button>
    </>
  );
}
