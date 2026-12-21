"use client";

import { useEffect, useRef, useState } from "react";

const DEFAULT_HOVER_DELAY_MS = 700;

function shouldSkipAutoPreview(): boolean {
  if (typeof window === "undefined") return true;
  if (
    typeof window.matchMedia === "function" &&
    (window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
      !window.matchMedia("(hover: hover)").matches)
  ) {
    return true;
  }
  const nav = navigator as Navigator & { connection?: { saveData?: boolean } };
  return Boolean(nav.connection?.saveData);
}

/**
 * Desktop hover-preview video overlay for Server-compatible cards (`PosterCard`).
 * Attaches hover listeners to its closest `.group` card wrapper so Server Components can pass
 * `previewSrc` without turning the entire card into a Client Component.
 */
export function HoverPreviewVideo({
  src,
  delayMs = DEFAULT_HOVER_DELAY_MS,
}: {
  src: string;
  delayMs?: number;
}) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const timerRef = useRef<number | null>(null);
  const [active, setActive] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const target = host.closest(".group") ?? host.parentElement;
    if (!target) return;

    const clearTimer = () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };

    const handleEnter = () => {
      if (shouldSkipAutoPreview() || timerRef.current !== null) return;
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        setActive(true);
      }, delayMs);
    };

    const handleLeave = () => {
      clearTimer();
      setActive(false);
      setReady(false);
    };

    target.addEventListener("mouseenter", handleEnter);
    target.addEventListener("mouseleave", handleLeave);
    return () => {
      clearTimer();
      target.removeEventListener("mouseenter", handleEnter);
      target.removeEventListener("mouseleave", handleLeave);
    };
  }, [delayMs, src]);

  return (
    <div ref={hostRef} aria-hidden="true" className="pointer-events-none absolute inset-0">
      {active ? (
        <video
          aria-hidden="true"
          autoPlay
          loop
          muted
          playsInline
          preload="metadata"
          src={src}
          onPlaying={() => setReady(true)}
          className={`h-full w-full object-cover transition-opacity duration-300 ${
            ready ? "opacity-100" : "opacity-0"
          }`}
        />
      ) : null}
    </div>
  );
}
