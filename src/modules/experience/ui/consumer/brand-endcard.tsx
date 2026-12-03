"use client";

import Image from "next/image";
import Link from "next/link";

export type BrandEndcardLabels = {
  /** Heading: the localized `nextUp` string. */
  title: string;
  /** The countdown template, e.g. `Next in {n}s` — `{n}` is replaced with the remaining seconds. */
  nextIn: string;
  /** The reduced-motion affordance: an explicit advance action. */
  playNext: string;
  /** Dismisses the takeover. */
  cancel: string;
};

type BrandEndcardProps = {
  nextUp: { id: string; title: string; posterSrc: string };
  /** Seconds until the current episode ends; `0` means it has ended. */
  secondsLeft: number;
  /** When set, no countdown is shown and no auto-advance happens (`D6`). */
  reducedMotion: boolean;
  labels: BrandEndcardLabels;
  onCancel: () => void;
};

/**
 * The branded next-episode takeover (`D5`, §4.5): a full-screen overlay replacing the small
 * bottom-right card while `showNextUp` is true. Its Cancel and Play-next controls are real and
 * focusable (`D8`); it traps no focus and can always be dismissed.
 */
export function BrandEndcard({
  nextUp,
  secondsLeft,
  reducedMotion,
  labels,
  onCancel,
}: BrandEndcardProps) {
  return (
    <div className="okkhor-brand-endcard" role="dialog" aria-label={labels.title}>
      {/* eslint-disable-next-line @next/next/no-img-element -- decorative brand SVG */}
      <img
        src="/brand/okkhor-lockup-stacked.svg"
        alt=""
        width={140}
        height={44}
        className="okkhor-brand-endcard-lockup"
      />
      <p className="okkhor-brand-endcard-eyebrow">{labels.title}</p>
      <Image
        src={nextUp.posterSrc}
        alt=""
        width={240}
        height={135}
        className="okkhor-brand-endcard-art"
      />
      <p className="okkhor-brand-endcard-title">{nextUp.title}</p>

      {reducedMotion ? (
        <Link href={`/archive/${nextUp.id}`} className="okkhor-brand-endcard-cta">
          {labels.playNext}
        </Link>
      ) : (
        <p className="okkhor-brand-endcard-count" aria-hidden="true">
          {labels.nextIn.replace("{n}", String(secondsLeft))}
        </p>
      )}

      <button type="button" onClick={onCancel} className="okkhor-brand-endcard-cancel">
        {labels.cancel}
      </button>
    </div>
  );
}
