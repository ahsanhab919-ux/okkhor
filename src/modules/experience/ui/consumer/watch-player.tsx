"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
} from "react";

import type { PlaybackSource } from "./playback-source";
import { isResumable, readWatchProgress, writeWatchProgress } from "./watch-state";

/** A caption track resolved to a browser-playable URL by the server page. */
export type WatchPlayerTrack = { language: "bn" | "en"; label: string; src: string };

/** The player island's whole contract (`ADR-002`): plain data in, no entities, no repository. */
export type WatchPlayerProps = {
  id: string;
  title: string;
  posterSrc: string;
  source: PlaybackSource;
  captions: WatchPlayerTrack[];
  nextUp?: { id: string; title: string; posterSrc: string };
  /** Hero variant: begin muted and playing. Ignored under `prefers-reduced-motion`. */
  autoplayMuted?: boolean;
  /** Hero variant: no back chevron, no full chrome saturation. */
  compact?: boolean;
};

const PLAYBACK_RATES = [0.5, 0.75, 1, 1.25, 1.5, 2] as const;
const PROGRESS_WRITE_INTERVAL_MS = 5000;
const CHROME_HIDE_DELAY_MS = 3000;
const NEXT_UP_WINDOW_SECONDS = 20;

function formatClock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) {
    return "0:00";
  }

  const total = Math.floor(seconds);
  const minutes = Math.floor(total / 60);
  const rest = total % 60;

  return `${minutes}:${String(rest).padStart(2, "0")}`;
}

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }

  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

const CONTROL_CLASS =
  "inline-flex h-11 w-11 items-center justify-center rounded-full text-white/90 transition-colors hover:bg-white/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white";

/**
 * The consumer video player: custom Netflix-style chrome over a real `<video>` element, so the
 * experience is identical on every viewport and every control is a labelled button. Captions stay
 * real `<track>` elements, so native rendering and the browser's own caption menu keep working.
 *
 * The island writes a resume position to the device every ~5s through `watch-state`, and pushes the
 * next title when the current one ends.
 */
export function WatchPlayer({
  id,
  title,
  posterSrc,
  source,
  captions,
  nextUp,
  autoplayMuted = false,
  compact = false,
}: WatchPlayerProps) {
  const router = useRouter();
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastWriteRef = useRef(0);

  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(autoplayMuted);
  const [rate, setRate] = useState<number>(1);
  const [captionsOn, setCaptionsOn] = useState(true);
  const [chromeVisible, setChromeVisible] = useState(true);
  const [menu, setMenu] = useState<"none" | "speed" | "captions">("none");
  const [failed, setFailed] = useState(false);
  const [showNextUp, setShowNextUp] = useState(false);

  const playable = source.kind === "file" && !failed;

  // Restore a real resume position for this title before the visitor touches anything.
  useEffect(() => {
    const video = videoRef.current;
    if (!video || source.kind !== "file") {
      return;
    }

    const entry = readWatchProgress()[id];
    if (isResumable(entry)) {
      video.currentTime = entry.positionSeconds;
      setCurrentTime(entry.positionSeconds);
    }
  }, [id, source.kind]);

  const persist = useCallback(
    (positionSeconds: number, durationSeconds: number) => {
      writeWatchProgress(id, positionSeconds, durationSeconds);
    },
    [id],
  );

  const handleTimeUpdate = useCallback(() => {
    const video = videoRef.current;
    if (!video) {
      return;
    }

    setCurrentTime(video.currentTime);
    setDuration(video.duration || 0);

    const now = Date.now();
    if (now - lastWriteRef.current >= PROGRESS_WRITE_INTERVAL_MS) {
      lastWriteRef.current = now;
      persist(video.currentTime, video.duration || 0);
    }

    if (nextUp && video.duration > 0) {
      setShowNextUp(video.duration - video.currentTime <= NEXT_UP_WINDOW_SECONDS);
    }
  }, [nextUp, persist]);

  const revealChrome = useCallback(() => {
    setChromeVisible(true);

    if (hideTimerRef.current) {
      clearTimeout(hideTimerRef.current);
    }

    hideTimerRef.current = setTimeout(() => setChromeVisible(false), CHROME_HIDE_DELAY_MS);
  }, []);

  useEffect(() => {
    if (playing) {
      revealChrome();

      return;
    }

    if (hideTimerRef.current) {
      clearTimeout(hideTimerRef.current);
    }
    setChromeVisible(true);
  }, [playing, revealChrome]);

  useEffect(() => {
    return () => {
      if (hideTimerRef.current) {
        clearTimeout(hideTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!autoplayMuted || prefersReducedMotion()) {
      return;
    }

    const video = videoRef.current;
    if (!video) {
      return;
    }

    video.muted = true;
    setMuted(true);
    void video.play().catch(() => {
      // A blocked autoplay just leaves the poster in place; the visitor can press play.
    });
  }, [autoplayMuted]);

  const togglePlay = useCallback(() => {
    const video = videoRef.current;
    if (!video) {
      return;
    }

    if (video.paused) {
      void video.play().catch(() => setFailed(true));

      return;
    }

    video.pause();
  }, []);

  const seekBy = useCallback((delta: number) => {
    const video = videoRef.current;
    if (!video) {
      return;
    }

    const next = Math.min(Math.max(video.currentTime + delta, 0), video.duration || 0);
    video.currentTime = next;
    setCurrentTime(next);
  }, []);

  const seekToRatio = useCallback((ratio: number) => {
    const video = videoRef.current;
    if (!video || !video.duration) {
      return;
    }

    video.currentTime = video.duration * ratio;
    setCurrentTime(video.currentTime);
  }, []);

  const setVolumeLevel = useCallback((next: number) => {
    const video = videoRef.current;
    const clamped = Math.min(Math.max(next, 0), 1);

    setVolume(clamped);
    setMuted(clamped === 0);

    if (video) {
      video.volume = clamped;
      video.muted = clamped === 0;
    }
  }, []);

  const toggleMute = useCallback(() => {
    const video = videoRef.current;

    setMuted((value) => {
      const next = !value;
      if (video) {
        video.muted = next;
      }

      return next;
    });
  }, []);

  const changeRate = useCallback((next: number) => {
    const video = videoRef.current;
    if (video) {
      video.playbackRate = next;
    }

    setRate(next);
    setMenu("none");
  }, []);

  const toggleFullscreen = useCallback(async () => {
    const container = containerRef.current;
    if (!container) {
      return;
    }

    if (document.fullscreenElement) {
      await document.exitFullscreen?.();

      return;
    }

    await container.requestFullscreen?.();
  }, []);

  const togglePip = useCallback(async () => {
    const video = videoRef.current as
      | (HTMLVideoElement & { requestPictureInPicture?: () => Promise<unknown> })
      | null;
    const doc = document as Document & { exitPictureInPicture?: () => Promise<void> };

    if (!video?.requestPictureInPicture) {
      return;
    }

    try {
      if (doc.pictureInPictureElement) {
        await doc.exitPictureInPicture?.();

        return;
      }

      await video.requestPictureInPicture();
    } catch {
      // Picture-in-picture can be refused; playback continues in place.
    }
  }, []);

  const handleScrub = useCallback((event: ChangeEvent<HTMLInputElement>) => {
    const video = videoRef.current;
    const next = Number(event.target.value);

    if (video) {
      video.currentTime = next;
    }

    setCurrentTime(next);
  }, []);

  const handleKeyDown = useCallback(
    (event: KeyboardEvent<HTMLDivElement>) => {
      const key = event.key;

      if (key === " " || key === "k") {
        event.preventDefault();
        togglePlay();

        return;
      }

      if (key === "ArrowLeft" || key === "j") {
        event.preventDefault();
        seekBy(-10);

        return;
      }

      if (key === "ArrowRight" || key === "l") {
        event.preventDefault();
        seekBy(10);

        return;
      }

      if (key === "ArrowUp") {
        event.preventDefault();
        setVolumeLevel(volume + 0.1);

        return;
      }

      if (key === "ArrowDown") {
        event.preventDefault();
        setVolumeLevel(volume - 0.1);

        return;
      }

      if (key === "m") {
        toggleMute();

        return;
      }

      if (key === "f") {
        void toggleFullscreen();

        return;
      }

      if (key === "c") {
        setCaptionsOn((value) => !value);

        return;
      }

      if (/^[0-9]$/.test(key)) {
        seekToRatio(Number(key) / 10);
      }
    },
    [seekBy, seekToRatio, setVolumeLevel, toggleFullscreen, toggleMute, togglePlay, volume],
  );

  if (source.kind === "unavailable" || failed) {
    return (
      <div className="relative aspect-video w-full overflow-hidden rounded-3xl border border-outline-variant/25 bg-surface-container">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={posterSrc}
          alt={title}
          className="absolute inset-0 h-full w-full object-cover opacity-30"
        />
        <div className="relative flex h-full items-center justify-center px-6 text-center">
          <div>
            <span className="material-symbols-outlined text-4xl text-on-surface-variant">
              movie_off
            </span>
            <p className="mt-2 text-sm text-on-surface-variant">This video is not available yet.</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      tabIndex={0}
      aria-label={`${title} player`}
      onKeyDown={handleKeyDown}
      onPointerMove={revealChrome}
      onPointerLeave={() => playing && setChromeVisible(false)}
      className="group relative aspect-video w-full overflow-hidden rounded-3xl border border-outline-variant/25 bg-black focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
    >
      <video
        ref={videoRef}
        className="h-full w-full bg-black motion-reduce:transition-none"
        poster={posterSrc}
        preload="metadata"
        playsInline
        src={source.src}
        muted={muted}
        onClick={togglePlay}
        onDoubleClick={() => void toggleFullscreen()}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onTimeUpdate={handleTimeUpdate}
        onLoadedMetadata={handleTimeUpdate}
        onError={() => setFailed(true)}
        onEnded={() => {
          persist(duration, duration);
          setShowNextUp(false);

          if (nextUp) {
            router.push(`/archive/${nextUp.id}`);
          }
        }}
      >
        {captions.map((track) => (
          <track
            key={track.language}
            kind="captions"
            src={track.src}
            srcLang={track.language}
            label={track.label}
            default={captionsOn && track.language === "bn"}
          />
        ))}
      </video>

      {!compact && (
        <div
          className={`pointer-events-none absolute inset-x-0 top-0 flex items-center gap-2 bg-gradient-to-b from-black/80 to-transparent p-3 transition-opacity sm:p-4 ${
            chromeVisible ? "opacity-100" : "opacity-0"
          }`}
        >
          <Link
            href="/archive"
            className={`pointer-events-auto ${CONTROL_CLASS}`}
            aria-label="Back to Watch"
          >
            <span className="material-symbols-outlined">arrow_back</span>
          </Link>
          <p className="min-w-0 flex-1 truncate text-sm font-bold text-white sm:text-base">
            {title}
          </p>
        </div>
      )}

      <div
        className={`pointer-events-none absolute inset-0 flex items-center justify-center gap-3 transition-opacity sm:gap-6 ${
          chromeVisible ? "opacity-100" : "opacity-0"
        }`}
      >
        <button
          type="button"
          onClick={() => seekBy(-10)}
          aria-label="Rewind 10 seconds"
          className={`pointer-events-auto ${CONTROL_CLASS}`}
        >
          <span className="material-symbols-outlined">replay_10</span>
        </button>
        <button
          type="button"
          onClick={togglePlay}
          aria-label={playing ? "Pause" : "Play"}
          className={`pointer-events-auto h-14 w-14 sm:h-16 sm:w-16 ${CONTROL_CLASS}`}
        >
          <span className="material-symbols-outlined text-3xl">
            {playing ? "pause" : "play_arrow"}
          </span>
        </button>
        <button
          type="button"
          onClick={() => seekBy(10)}
          aria-label="Forward 10 seconds"
          className={`pointer-events-auto ${CONTROL_CLASS}`}
        >
          <span className="material-symbols-outlined">forward_10</span>
        </button>
      </div>

      {showNextUp && nextUp && (
        <div className="absolute bottom-20 right-3 w-64 overflow-hidden rounded-2xl border border-white/20 bg-black/80 p-3 sm:bottom-24 sm:right-4">
          <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-white/70">
            Next up
          </p>
          <Link href={`/archive/${nextUp.id}`} className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={nextUp.posterSrc} alt="" className="h-12 w-20 rounded-lg object-cover" />
            <span className="line-clamp-2 text-xs font-bold text-white">{nextUp.title}</span>
          </Link>
        </div>
      )}

      <div
        className={`absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 to-transparent p-3 transition-opacity sm:p-4 ${
          chromeVisible ? "opacity-100" : "opacity-0"
        }`}
      >
        <input
          type="range"
          aria-label="Seek"
          aria-valuetext={`${formatClock(currentTime)} of ${formatClock(duration)}`}
          min={0}
          max={duration || 0}
          step="any"
          value={currentTime}
          onChange={handleScrub}
          className="h-11 w-full cursor-pointer appearance-none bg-transparent accent-primary"
        />

        <div className="relative flex items-center gap-1 sm:gap-2">
          <button
            type="button"
            onClick={togglePlay}
            aria-label={playing ? "Pause" : "Play"}
            className={CONTROL_CLASS}
          >
            <span className="material-symbols-outlined">{playing ? "pause" : "play_arrow"}</span>
          </button>

          <span className="mr-1 text-[11px] font-bold tabular-nums text-white/85 sm:text-xs">
            {formatClock(currentTime)} / {formatClock(duration)}
          </span>

          <button
            type="button"
            onClick={toggleMute}
            aria-label={muted ? "Unmute" : "Mute"}
            className={`${CONTROL_CLASS} hidden sm:inline-flex`}
          >
            <span className="material-symbols-outlined">
              {muted ? "volume_off" : "volume_up"}
            </span>
          </button>

          <input
            type="range"
            aria-label="Volume"
            min={0}
            max={1}
            step={0.05}
            value={muted ? 0 : volume}
            onChange={(event) => setVolumeLevel(Number(event.target.value))}
            className="hidden h-11 w-24 cursor-pointer appearance-none bg-transparent accent-primary sm:block"
          />

          <button
            type="button"
            onClick={() => setMenu(menu === "speed" ? "none" : "speed")}
            aria-expanded={menu === "speed"}
            className="hidden h-11 items-center rounded-full px-3 text-xs font-bold text-white/90 hover:bg-white/15 sm:inline-flex"
          >
            {rate}×
          </button>

          {menu === "speed" && (
            <div className="absolute bottom-14 right-24 rounded-2xl border border-white/20 bg-black/90 p-1">
              {PLAYBACK_RATES.map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => changeRate(option)}
                  className={`block w-full rounded-lg px-4 py-2 text-left text-xs font-bold ${
                    rate === option ? "text-primary" : "text-white/85 hover:bg-white/10"
                  }`}
                >
                  {option}×
                </button>
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={() => setCaptionsOn((value) => !value)}
            aria-pressed={captionsOn}
            aria-label={
              captions.length > 0 ? "Captions and subtitles" : "Captions and subtitles (unavailable)"
            }
            disabled={captions.length === 0}
            className={CONTROL_CLASS}
          >
            <span className="material-symbols-outlined">
              {captionsOn ? "subtitles" : "subtitles_off"}
            </span>
          </button>

          <div className="flex-1" />

          <button
            type="button"
            onClick={() => void togglePip()}
            aria-label="Picture in picture"
            className={`${CONTROL_CLASS} hidden sm:inline-flex`}
          >
            <span className="material-symbols-outlined">picture_in_picture_alt</span>
          </button>

          <button
            type="button"
            onClick={() => void toggleFullscreen()}
            aria-label="Fullscreen"
            className={CONTROL_CLASS}
          >
            <span className="material-symbols-outlined">fullscreen</span>
          </button>
        </div>
      </div>

      {!playable && (
        <p className="absolute inset-x-0 top-1/2 px-6 text-center text-sm text-white">
          This video is not available yet.
        </p>
      )}
    </div>
  );
}
