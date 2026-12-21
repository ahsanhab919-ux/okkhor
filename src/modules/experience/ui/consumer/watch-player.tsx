"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
  type PointerEvent,
} from "react";

import { BrandEndcard } from "./brand-endcard";
import { BrandIntro } from "./brand-intro";
import { BrandWatermark } from "./brand-watermark";
import { PlayerMenu } from "./player-menus";
import { createPlaybackSessionId, emitPlaybackEvent } from "./playback-events";
import { createQoeAccumulator } from "./qoe-accumulator";
import type { PlaybackSource } from "./playback-source";
import {
  COMPLETION_RATIO,
  isResumable,
  readWatchProgress,
  writeWatchProgress,
} from "./watch-state";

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
  /**
   * Hero backdrop variant: fills its positioned parent edge-to-edge (no 16:9 card, `object-cover`)
   * and renders no interactive chrome — no title bar, transport buttons, or control bar. The
   * autoplay-muted playback and the brand buffering indicator are kept. `showMuteControl` is the one
   * explicit opt-in exception.
   */
  compact?: boolean;
  /**
   * The compact backdrop's one opt-in control: a mute/unmute toggle in the top-right corner, so a
   * visitor can silence the autoplay-muted billboard. Off by default, so `compact` stays chrome-free
   * unless a caller asks for exactly this control.
   */
  showMuteControl?: boolean;
  /**
   * The account-backed resume position (seconds), resolved by the server page for a signed-in
   * member. Device-local storage takes precedence, so a per-device position is never clobbered.
   */
  initialResumeSeconds?: number;
  /**
   * The published episode id. When set, the island also writes progress back to the account
   * (`POST /api/watch/progress`), so resume follows the member across devices.
   */
  episodeId?: string;
  /**
   * Whether the viewer holds a session. The account progress write is members-only, so an anonymous
   * viewer must not fire the doomed request — it would 401 and log a console error on the public
   * Watch page. Defaults to `true` so the island's other call sites and its own tests keep their
   * behaviour; the Watch title page always passes the server-resolved value.
   */
  isAuthenticated?: boolean;
  /**
   * The published episode id of a **members-only** title. When set, the island opens an admitted
   * playback stream for it (`POST /api/playback/stream`), heartbeats it and releases it on unmount,
   * so HLS delivery is bound to a stream admitted against the tier's concurrency cap (`§4.5-2`,
   * D5). Left unset for free titles and marketing backdrops, which need no admission.
   */
  streamEpisodeId?: string;
  /** Localized player strings; any missing key falls back to its English default (`§4.10`). */
  labels?: WatchPlayerLabels;
  /** Marks a free-sample playthrough so the first play reports `sample_start` (`§4.8`). */
  isSample?: boolean;
  /**
   * The tier's maximum video height in pixels (§4.5-4). When set, playback is capped to the highest
   * ladder rendition at or below it; a free viewer is passed the lowest tier's height. Only ever
   * lowers the ceiling, so it composes with — and never overrides — the "Data saver" toggle.
   */
  maxVideoHeight?: number;
};

/**
 * Every user-facing string in the player, so the island can be localized (`§4.10`). All keys are
 * optional: the English default is used when a key is absent, so existing call sites (and the
 * integration test) keep working without a catalog.
 */
export type WatchPlayerLabels = {
  unavailable?: string;
  playbackFailed?: string;
  retry?: string;
  backToWatch?: string;
  rewind?: string;
  forward?: string;
  play?: string;
  pause?: string;
  mute?: string;
  unmute?: string;
  seek?: string;
  volume?: string;
  playbackSpeed?: string;
  captions?: string;
  captionsOff?: string;
  captionsUnavailable?: string;
  pictureInPicture?: string;
  fullscreen?: string;
  dataSaver?: string;
  buffering?: string;
  stalled?: string;
  nextUp?: string;
  introAlt?: string;
  cancelAutoAdvance?: string;
  playNext?: string;
  nextIn?: string;
  tooManyDevices?: string;
  tooManyDevicesBody?: string;
  anotherDevice?: string;
  stopStream?: string;
  tryAgain?: string;
};

const PLAYBACK_RATES = [0.5, 0.75, 1, 1.25, 1.5, 2] as const;
const PROGRESS_WRITE_INTERVAL_MS = 5000;
/**
 * The playback-stream heartbeat cadence. Mirrors `STREAM_HEARTBEAT_INTERVAL_SECONDS` in the
 * playback-stream domain without importing that module into the client bundle; a stream whose
 * heartbeat is older than the 120 s stale window stops counting against the cap (`D5`).
 */
const STREAM_HEARTBEAT_INTERVAL_MS = 5000;
/** Account writes are heavier than device writes, so they are throttled far apart. */
const SERVER_WRITE_INTERVAL_MS = 15000;
const CHROME_HIDE_DELAY_MS = 3000;
const NEXT_UP_WINDOW_SECONDS = 20;

/** Self-heals allowed before a fatal hls.js error becomes terminal; reset on `canplay` (`D6`). */
const PLAYBACK_RECOVERY_ATTEMPTS = 2;

/** How often a stall may report `rebuffer` (`§4.8`); a flapping connection must not spam events. */
const REBUFFER_REPORT_INTERVAL_MS = 10000;

const DEFAULT_LABELS: Required<WatchPlayerLabels> = {
  unavailable: "This video is not available yet.",
  playbackFailed: "Playback failed. Check your connection and try again.",
  retry: "Retry",
  backToWatch: "Back to Watch",
  rewind: "Rewind 10 seconds",
  forward: "Forward 10 seconds",
  play: "Play",
  pause: "Pause",
  mute: "Mute",
  unmute: "Unmute",
  seek: "Seek",
  volume: "Volume",
  playbackSpeed: "Playback speed",
  captions: "Captions and subtitles",
  captionsOff: "Off",
  captionsUnavailable: "Captions and subtitles (unavailable)",
  pictureInPicture: "Picture in picture",
  fullscreen: "Fullscreen",
  dataSaver: "Data saver",
  buffering: "Buffering",
  stalled: "Still loading. Your connection may be slow.",
  nextUp: "Next up",
  introAlt: "Okkhor",
  cancelAutoAdvance: "Cancel",
  playNext: "Play next",
  nextIn: "Next in {n}s",
  tooManyDevices: "Watching on too many devices",
  tooManyDevicesBody:
    "Your plan limits how many streams can play at once. Stop another stream to keep watching.",
  anotherDevice: "Another device",
  stopStream: "Stop",
  tryAgain: "Try again",
};

/*
 * S1 — buffering indicator timings. A spinner that flickers in for 80ms reads as a bug, so the
 * indicator waits before appearing and then holds; a spinner on every scrub is noise, so a seek
 * waits longer than a genuine stall. See
 * docs/archive/plans/2026-12-02-video-experience-improvements.md (§S1).
 */
const BUFFER_SHOW_DELAY_MS = 150;
const BUFFER_SEEK_DELAY_MS = 400;
const BUFFER_MIN_VISIBLE_MS = 500;
const BUFFER_RESHOW_GUARD_MS = 700;
const BUFFER_STALL_AFTER_MS = 8000;

function formatClock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) {
    return "0:00";
  }

  const total = Math.floor(seconds);
  const minutes = Math.floor(total / 60);
  const rest = total % 60;

  return `${minutes}:${String(rest).padStart(2, "0")}`;
}

/** The buffered share (0..1) of a media element, tolerant of jsdom's empty `TimeRanges`. */
function readBufferedRatio(video: HTMLVideoElement, total: number): number {
  if (!Number.isFinite(total) || total <= 0 || video.buffered.length === 0) {
    return 0;
  }

  const bufferedEnd = video.buffered.end(video.buffered.length - 1);

  return Math.min(1, Math.max(0, bufferedEnd / total));
}

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }

  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * A delivery URL that authorizes the request by itself, so the request must carry no cookie. A
 * presigned R2 GET embeds its signature in the query string (`X-Amz-Signature`); the CDN edge's
 * token URLs (`buildCdnDeliveryUrl`) do not. Keeping credentials off a self-signed URI is what makes
 * playback work under direct R2 presign — R2 answers a *credentialed* cross-origin GET without
 * `Access-Control-Allow-Credentials`, which the browser rejects before the segment is read.
 */
function isSelfAuthorizingObjectUrl(url: string): boolean {
  return /[?&]X-Amz-Signature=/.test(url);
}

/** The ladder index at or below `maxVideoHeight`; `-1` means "no cap". Used for `autoLevelCapping`. */
export function pickCappedLevelIndex(
  levels: readonly { height?: number }[],
  maxVideoHeight?: number,
): number {
  if (!maxVideoHeight || levels.length === 0) {
    return -1;
  }

  let best = -1;

  for (let index = 0; index < levels.length; index += 1) {
    const height = levels[index]?.height ?? 0;

    if (height <= maxVideoHeight && (best === -1 || height > (levels[best]?.height ?? 0))) {
      best = index;
    }
  }

  return best === -1 ? 0 : best;
}

const CONTROL_BASE_CLASS =
  "shrink-0 scroll-mt-20 items-center justify-center rounded-full text-white/90 transition-colors hover:bg-white/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white";

const CONTROL_CLASS = `inline-flex h-11 w-11 ${CONTROL_BASE_CLASS}`;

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
  showMuteControl = false,
  initialResumeSeconds,
  episodeId,
  isAuthenticated = true,
  streamEpisodeId,
  labels: labelOverrides,
  isSample = false,
  maxVideoHeight,
}: WatchPlayerProps) {
  const labels = { ...DEFAULT_LABELS, ...labelOverrides };
  const router = useRouter();
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastWriteRef = useRef(0);
  const lastServerWriteRef = useRef(0);
  const latestRef = useRef({ position: 0, duration: 0 });
  const startedRef = useRef(false);
  const lastRebufferRef = useRef(0);
  const recoveryAttemptsRef = useRef(0);
  const hlsRef = useRef<{
    destroy: () => void;
    autoLevelCapping: number;
    levels?: { height?: number }[];
  } | null>(null);
  const qualityCapRef = useRef(-1);
  const dataSaverRef = useRef(false);
  const [sessionId] = useState(() => createPlaybackSessionId());
  const [qoe] = useState(() => createQoeAccumulator());

  // Captions open on the Bengali track (falling back to the first) when the episode has any, exactly
  // as the server resolved them; an episode with no tracks opens on "Off".
  const preferredCaptionLanguage =
    (captions.find((track) => track.language === "bn") ?? captions[0])?.language ?? null;

  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [bufferedRatio, setBufferedRatio] = useState(0);
  const [seekPreview, setSeekPreview] = useState<{ ratio: number; label: string } | null>(null);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(autoplayMuted);
  const [rate, setRate] = useState<number>(1);
  const [selectedCaption, setSelectedCaption] = useState<string | null>(preferredCaptionLanguage);
  const [chromeVisible, setChromeVisible] = useState(true);
  const [menu, setMenu] = useState<"none" | "speed" | "captions">("none");
  const [failed, setFailed] = useState(false);
  const [showNextUp, setShowNextUp] = useState(false);
  const [focusWithin, setFocusWithin] = useState(false);
  const [bufferVisible, setBufferVisible] = useState(false);
  const [stalled, setStalled] = useState(false);
  const [pipSupported, setPipSupported] = useState(false);
  useEffect(() => {
    setPipSupported(typeof document !== "undefined" && document.pictureInPictureEnabled === true);
  }, []);
  const [dataSaver, setDataSaver] = useState(false);

  /**
   * The member's other active streams, set when admission is refused for concurrency (`§4.5-2`).
   * Non-null means the "Watching on too many devices" dialog is up; each entry can be stopped.
   */
  const [concurrency, setConcurrency] = useState<{ id: string; startedAt: string }[] | null>(null);
  /** The id of the stream this player currently holds open (admitted via `POST /api/playback/stream`). */
  const streamIdRef = useRef<string | null>(null);
  /**
   * Whether an admitted stream is held for `streamEpisodeId`. HLS attach waits on this so the first
   * playlist request carries an admitted stream — the broker would otherwise refuse it (`§4.5-2`).
   * Always `false` when `streamEpisodeId` is unset, which leaves free titles unaffected.
   */
  const [streamReady, setStreamReady] = useState(false);

  // The motion contract for every brand surface (`D6`). SSR has no `matchMedia`, so the setting is
  // read after mount rather than during render — a reduced-motion client and the server would
  // otherwise emit different intro markup and React would flag a hydration mismatch. The ref holds
  // the settled value for effect bodies that run before this state update is applied.
  const [reducedMotion, setReducedMotion] = useState(false);
  const reducedMotionRef = useRef(false);
  const [introReady, setIntroReady] = useState(false);

  useEffect(() => {
    const value = prefersReducedMotion();
    reducedMotionRef.current = value;
    setReducedMotion(value);
  }, []);

  const [nextUpCancelled, setNextUpCancelled] = useState(false);
  const endcardShownRef = useRef(false);
  const nextCountdown = nextUp ? Math.max(0, Math.ceil(duration - currentTime)) : 0;

  // S1 — buffering indicator, driven by a mutable ref so the timers never read stale state.
  const bufferVisibleRef = useRef(false);
  const bufferShownAtRef = useRef(0);
  const bufferLastHiddenAtRef = useRef(0);
  const bufferShowTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const bufferHideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const bufferStallTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seekingRef = useRef(false);

  // Keyboard focus keeps the controls on screen even after the idle timer hides them.
  const chromeShown = chromeVisible || focusWithin;

  // Restore a real resume position for this title before the visitor touches anything. The
  // device-local position wins; when this device has none, the account-backed position is used,
  // which is what makes resume follow a member across devices.
  useEffect(() => {
    const video = videoRef.current;
    if (!video || source.kind === "unavailable") {
      return;
    }

    const entry = readWatchProgress()[id];
    const desired = isResumable(entry) ? entry.positionSeconds : (initialResumeSeconds ?? 0);

    if (desired <= 0) {
      return;
    }

    const applyResume = () => {
      video.currentTime = desired;
      setCurrentTime(desired);
    };

    // A progressive `file` is seekable as soon as it is rendered. An HLS/Stream source has no
    // seekable media until its manifest attaches, so a seek applied now would be dropped — wait for
    // the duration to become known instead (`US-5.1`/`US-5.2`, which cover the members-only titles).
    if (source.kind === "file" || (video.readyState >= 1 && video.duration > 0)) {
      applyResume();

      return;
    }

    video.addEventListener("loadedmetadata", applyResume, { once: true });

    return () => video.removeEventListener("loadedmetadata", applyResume);
  }, [id, source.kind, initialResumeSeconds]);

  // HLS attach (`§4.4`): hls.js drives the ladder wherever it can attach; a browser without Media
  // Source falls back to its own HLS engine. A `file` source needs no engine and keeps its plain
  // `src` attribute.
  useEffect(() => {
    const video = videoRef.current;
    if (!video || source.kind !== "hls" || failed) {
      return;
    }

    // A members-only title waits for its admitted stream before the first playlist request, so the
    // broker never sees a request the member cannot yet be served (`§4.5-2`). Free titles attach
    // immediately, because they hold no `streamEpisodeId`.
    if (streamEpisodeId && !streamReady) {
      return;
    }

    const src = source.src;

    let cancelled = false;

    const resetRecovery = () => {
      recoveryAttemptsRef.current = 0;
    };

    void import("hls.js").then(({ default: Hls }) => {
      if (cancelled) {
        return;
      }

      // Prefer hls.js wherever Media Source is available, so the ladder, the quality ceiling, the
      // recovery budget and the per-request credential scope all stay ours. Only a browser that
      // cannot attach hls.js falls back to its own HLS engine — an iOS/Android WebView, say — where
      // the `<video crossOrigin="use-credentials">` carries the viewer cookie for CDN delivery. The
      // order matters: `canPlayType("application/vnd.apple.mpegurl")` is no longer Safari-only, so
      // testing it first would hand Chrome's own HLS engine the segment requests, which cannot be
      // scoped per request and so cannot drop the credentials a presigned R2 URL must not send.
      if (!Hls.isSupported()) {
        if (video.canPlayType("application/vnd.apple.mpegurl")) {
          video.crossOrigin = "use-credentials";
          video.src = src;

          return;
        }

        setFailed(true);

        return;
      }

      const hls = new Hls({
        enableWorker: true,
        // Paid segments are fetched cross-origin from the media host. When delivery traverses the
        // CDN edge, the edge verifies the signed `okkhor_media` viewer cookie (`M8`), so credentials
        // must ride along on its token URLs. A presigned R2 URL carries its own authorization and
        // must be fetched *without* credentials (see `isSelfAuthorizingObjectUrl`); same-origin
        // playlist requests are unaffected either way.
        xhrSetup: (xhr, url) => {
          xhr.withCredentials = !isSelfAuthorizingObjectUrl(url);
        },
      });
      hlsRef.current = hls;

      video.addEventListener("canplay", resetRecovery);

      /**
       * A bounded self-heal (`D6`, `D7`). Returns `true` when the error was handled; only a
       * recovery past the budget falls through to the terminal failure UI.
       */
      const recover = (
        kind: "network" | "media" | "forbidden",
        data: { type: string; response?: { code?: number } },
      ): boolean => {
        if (recoveryAttemptsRef.current >= PLAYBACK_RECOVERY_ATTEMPTS) {
          return false;
        }

        recoveryAttemptsRef.current += 1;
        emitPlaybackEvent({
          name: "playback_recovery",
          sessionId,
          episodeId,
          properties: {
            engine: "hls.js",
            type: data.type,
            attempt: recoveryAttemptsRef.current,
            status: data.response?.code,
          },
        });

        if (kind === "forbidden") {
          // The signed segment TTL expired: re-broker the playlist for freshly-signed segments
          // (and a refreshed viewer cookie) (`D7`, `M8`).
          hls.loadSource(src);
        } else if (kind === "media") {
          hls.recoverMediaError();
        } else {
          hls.startLoad();
        }

        return true;
      };

      hls.loadSource(src);
      hls.attachMedia(video);

      hls.on(Hls.Events.FRAG_LOADED, (_event, data) => {
        qoe.bytes(data.frag.stats.loaded);
      });
      hls.on(Hls.Events.LEVEL_SWITCHED, (_event, data) => {
        qoe.rendition(hls.levels?.[data.level]?.height ?? 0);
      });
      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (!data.fatal) {
          return;
        }

        if (
          data.type === Hls.ErrorTypes.NETWORK_ERROR &&
          data.response?.code === 403 &&
          recover("forbidden", data)
        ) {
          return;
        }

        if (data.type === Hls.ErrorTypes.NETWORK_ERROR && recover("network", data)) {
          return;
        }

        if (data.type === Hls.ErrorTypes.MEDIA_ERROR && recover("media", data)) {
          return;
        }

        emitPlaybackEvent({
          name: "playback_start_failure",
          sessionId,
          episodeId,
          properties: { engine: "hls.js", type: data.type },
        });
        qoe.failure();
        setFailed(true);
      });

      // The tier's quality cap can only be applied once the ladder is known (§4.5-4). It composes
      // with the "Data saver" toggle: saver forces level 0, otherwise the cap is the ceiling.
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        qualityCapRef.current = pickCappedLevelIndex(hls.levels ?? [], maxVideoHeight);

        if (qualityCapRef.current >= 0 && !dataSaverRef.current) {
          hls.autoLevelCapping = qualityCapRef.current;
        }
      });
    });

    return () => {
      cancelled = true;
      video.removeEventListener("canplay", resetRecovery);
      hlsRef.current?.destroy();
      hlsRef.current = null;
    };
  }, [source, failed, episodeId, sessionId, maxVideoHeight, streamEpisodeId, streamReady, qoe]);

  // "Data saver" caps playback to the lowest rendition (level 0) of the ladder (`§4.4`); without it
  // the tier quality cap (or no cap) is the ceiling. The two compose — the saver always wins (§4.5-4).
  useEffect(() => {
    dataSaverRef.current = dataSaver;

    if (hlsRef.current) {
      hlsRef.current.autoLevelCapping = dataSaver ? 0 : qualityCapRef.current;
    }
  }, [dataSaver]);

  // The `default` attribute only applies at parse time, so drive the live TextTrack modes to
  // reflect the caption-language menu (including its "Off" state) for the whole session.
  useEffect(() => {
    const video = videoRef.current;
    if (!video) {
      return;
    }

    const tracks = video.textTracks;
    for (let index = 0; index < tracks.length; index += 1) {
      const track = tracks[index];
      track.mode = selectedCaption && track.language === selectedCaption ? "showing" : "hidden";
    }
  }, [captions, selectedCaption]);

  const persist = useCallback(
    (positionSeconds: number, durationSeconds: number) => {
      writeWatchProgress(id, positionSeconds, durationSeconds);
    },
    [id],
  );

  /** Best-effort account write: a failed request must never interrupt playback. */
  const writeServerProgress = useCallback(
    (positionSeconds: number, completed: boolean) => {
      // Nothing to write for a title with no episode, and nothing the server would accept for an
      // anonymous viewer — the members-only endpoint would answer 401 (F5).
      if (!episodeId || !isAuthenticated) {
        return;
      }

      void fetch("/api/watch/progress", {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        keepalive: true,
        body: JSON.stringify({
          episodeId,
          positionSeconds: Math.round(positionSeconds),
          completed,
        }),
      }).catch(() => undefined);
    },
    [episodeId, isAuthenticated],
  );

  /**
   * Admits a playback stream for a members-only title (`§4.5-2`, `D5`). On success the returned
   * `streamId` is held for heartbeats and release; a `409` opens the "too many devices" dialog with
   * the member's other streams. Best-effort: a failed admission never interrupts the page — the HLS
   * broker refuses the members-only playlist and the player's own error path surfaces the failure.
   */
  const admitStream = useCallback(async () => {
    if (!streamEpisodeId) {
      return;
    }

    try {
      const response = await fetch("/api/playback/stream", {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        keepalive: true,
        body: JSON.stringify({ episodeId: streamEpisodeId }),
      });

      if (response.status === 201) {
        const body = (await response.json()) as { streamId?: string };

        if (body.streamId) {
          streamIdRef.current = body.streamId;
          setConcurrency(null);
          setStreamReady(true);
        }

        return;
      }

      if (response.status === 409) {
        const body = (await response.json()) as {
          activeStreams?: { id: string; startedAt: string }[];
        };

        setConcurrency(body.activeStreams ?? []);
        setStreamReady(false);
      }
    } catch {
      // Best-effort (above).
    }
  }, [streamEpisodeId]);

  /** Stops one of the member's other streams, then retries admission so this player can start. */
  const stopStream = useCallback(
    async (streamId: string) => {
      try {
        await fetch(`/api/playback/stream/${streamId}`, {
          method: "DELETE",
          credentials: "include",
          keepalive: true,
        });
      } catch {
        // Best-effort: retry admission regardless.
      }

      setConcurrency((current) =>
        current ? current.filter((stream) => stream.id !== streamId) : current,
      );
      await admitStream();
    },
    [admitStream],
  );

  const handleTimeUpdate = useCallback(() => {
    const video = videoRef.current;
    if (!video) {
      return;
    }

    setCurrentTime(video.currentTime);
    setDuration(video.duration || 0);

    const total = video.duration || 0;
    latestRef.current = { position: video.currentTime, duration: total };
    qoe.timeUpdate(video.currentTime);
    setBufferedRatio(readBufferedRatio(video, total));

    const now = Date.now();
    // Never persist a zero position, device-local or account: opening or merely loading a title
    // fires a `timeupdate` at ~0 s, and writing that zero would wipe the saved resume point — and
    // hide the title from the in-progress rail — before the member has watched anything
    // (`US-5.1`/`US-5.5`). Skipping it also leaves each interval open, so real progress saves promptly.
    const roundedPosition = Math.round(video.currentTime);

    if (roundedPosition > 0) {
      if (now - lastWriteRef.current >= PROGRESS_WRITE_INTERVAL_MS) {
        lastWriteRef.current = now;
        persist(video.currentTime, total);
      }

      if (episodeId && now - lastServerWriteRef.current >= SERVER_WRITE_INTERVAL_MS) {
        lastServerWriteRef.current = now;
        writeServerProgress(
          video.currentTime,
          total > 0 && video.currentTime >= total * COMPLETION_RATIO,
        );
      }
    }

    if (nextUp && video.duration > 0) {
      setShowNextUp(video.duration - video.currentTime <= NEXT_UP_WINDOW_SECONDS);
    }
  }, [nextUp, persist, episodeId, writeServerProgress, qoe]);

  /** The share of the episode the browser has buffered, for the seek bar's progress track. */
  const handleProgress = useCallback(() => {
    const video = videoRef.current;
    if (!video) {
      return;
    }

    setBufferedRatio(readBufferedRatio(video, video.duration || 0));
  }, []);

  // Flush the latest position to the account when the player unmounts — a member navigating away
  // mid-watch still resumes where they left off. `keepalive` lets the request outlive the unmount.
  useEffect(() => {
    return () => {
      if (!episodeId) {
        return;
      }

      const { position, duration: total } = latestRef.current;
      if (position > 0 && total > 0) {
        writeServerProgress(position, position >= total * COMPLETION_RATIO);
      }
    };
  }, [episodeId, writeServerProgress]);

  // Flush one lane-tagged QoE summary when the player goes away (§6.2). `pagehide` covers a tab close
  // or a navigation that never unmounts the island; the cleanup covers an in-app route change. The
  // guard makes the two mutually exclusive, so the session is reported exactly once.
  useEffect(() => {
    const lane = source.kind === "hls" ? "hls" : source.kind === "stream" ? "stream" : null;

    if (!lane) {
      return;
    }

    let flushed = false;
    const flush = () => {
      if (flushed) {
        return;
      }

      flushed = true;
      emitPlaybackEvent({
        name: "qoe_summary",
        sessionId,
        episodeId,
        properties: { ...qoe.snapshot(lane) },
      });
    };

    window.addEventListener("pagehide", flush);

    return () => {
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, [source.kind, qoe, sessionId, episodeId]);

  // Bind paid delivery to an admitted stream (`§4.5-2`, `D5`): for a members-only title, open a
  // stream, keep it alive with a heartbeat, and release it on unmount (or navigation, via
  // `keepalive`). The HLS broker refuses a members-only playlist without an active stream, so this
  // is what lets a paid title actually play — and the same admission enforces the tier's cap, which
  // is why the tier's concurrency limit cannot be bypassed by fetching a playlist directly.
  useEffect(() => {
    if (!streamEpisodeId || source.kind === "unavailable") {
      return;
    }

    let cancelled = false;
    let heartbeat: ReturnType<typeof setInterval> | null = null;

    const sendHeartbeat = async () => {
      const streamId = streamIdRef.current;
      if (!streamId) {
        return;
      }

      try {
        const response = await fetch("/api/playback/stream", {
          method: "POST",
          credentials: "include",
          headers: { "content-type": "application/json" },
          keepalive: true,
          body: JSON.stringify({ episodeId: streamEpisodeId, streamId }),
        });

        if (response.status === 404) {
          // The lease lapsed (server restart or the stale sweep) — re-admit so playback continues.
          streamIdRef.current = null;
          await admitStream();
        }
      } catch {
        // Best-effort: the next tick retries; a lapsed stream is re-admitted on the next heartbeat.
      }
    };

    void admitStream().then(() => {
      if (!cancelled) {
        heartbeat = setInterval(() => void sendHeartbeat(), STREAM_HEARTBEAT_INTERVAL_MS);
      }
    });

    return () => {
      cancelled = true;

      if (heartbeat) {
        clearInterval(heartbeat);
      }

      const streamId = streamIdRef.current;
      if (streamId) {
        streamIdRef.current = null;
        void fetch(`/api/playback/stream/${streamId}`, {
          method: "DELETE",
          credentials: "include",
          keepalive: true,
        }).catch(() => undefined);
      }
    };
  }, [streamEpisodeId, source.kind, admitStream]);

  // `D9` — the intro sting is one brand moment per playthrough, reported once, for the real player
  // only (the hero `compact` variant has no sting). The guard keeps it single even though
  // `reducedMotion` settles after mount; the ref carries that settled value.
  const introShownRef = useRef(false);
  useEffect(() => {
    if (compact || introShownRef.current) {
      return;
    }

    introShownRef.current = true;
    emitPlaybackEvent({
      name: "brand_intro_shown",
      sessionId,
      episodeId,
      properties: { reducedMotion: reducedMotionRef.current },
    });
  }, [compact, episodeId, sessionId]);

  // `D9` — the end-card takeover is reported once, the first time it becomes visible.
  useEffect(() => {
    if (compact || !showNextUp || !nextUp || nextUpCancelled || endcardShownRef.current) {
      return;
    }

    endcardShownRef.current = true;
    emitPlaybackEvent({
      name: "brand_endcard_shown",
      sessionId,
      episodeId,
      properties: { hasNextUp: true },
    });
  }, [compact, showNextUp, nextUp, nextUpCancelled, episodeId, sessionId]);

  const showBuffer = useCallback(() => {
    if (bufferVisibleRef.current) {
      // Already on screen — cancel a pending minimum-visible hide and stay up.
      if (bufferHideTimerRef.current) {
        clearTimeout(bufferHideTimerRef.current);
        bufferHideTimerRef.current = null;
      }

      return;
    }

    if (bufferShowTimerRef.current) {
      clearTimeout(bufferShowTimerRef.current);
      bufferShowTimerRef.current = null;
    }

    bufferVisibleRef.current = true;
    bufferShownAtRef.current = Date.now();
    setBufferVisible(true);
    setStalled(false);

    if (bufferStallTimerRef.current) {
      clearTimeout(bufferStallTimerRef.current);
    }

    bufferStallTimerRef.current = setTimeout(() => setStalled(true), BUFFER_STALL_AFTER_MS);
  }, []);

  const hideBuffer = useCallback(() => {
    if (bufferShowTimerRef.current) {
      clearTimeout(bufferShowTimerRef.current);
      bufferShowTimerRef.current = null;
    }

    if (bufferStallTimerRef.current) {
      clearTimeout(bufferStallTimerRef.current);
      bufferStallTimerRef.current = null;
    }

    setStalled(false);

    if (!bufferVisibleRef.current) {
      return;
    }

    const heldFor = Date.now() - bufferShownAtRef.current;
    const remaining = Math.max(0, BUFFER_MIN_VISIBLE_MS - heldFor);

    const finish = () => {
      bufferHideTimerRef.current = null;
      bufferVisibleRef.current = false;
      bufferLastHiddenAtRef.current = Date.now();
      setBufferVisible(false);
    };

    if (remaining > 0) {
      if (bufferHideTimerRef.current) {
        clearTimeout(bufferHideTimerRef.current);
      }

      bufferHideTimerRef.current = setTimeout(finish, remaining);

      return;
    }

    finish();
  }, []);

  const scheduleBuffer = useCallback(
    (delay: number) => {
      if (bufferVisibleRef.current) {
        // Buffering resumed while the indicator is still up — keep it up.
        if (bufferHideTimerRef.current) {
          clearTimeout(bufferHideTimerRef.current);
          bufferHideTimerRef.current = null;
        }

        return;
      }

      if (bufferShowTimerRef.current) {
        return;
      }

      bufferShowTimerRef.current = setTimeout(() => {
        bufferShowTimerRef.current = null;

        // Never flash twice in quick succession.
        if (Date.now() - bufferLastHiddenAtRef.current < BUFFER_RESHOW_GUARD_MS) {
          return;
        }

        showBuffer();
      }, delay);
    },
    [showBuffer],
  );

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

      if (bufferShowTimerRef.current) {
        clearTimeout(bufferShowTimerRef.current);
      }

      if (bufferHideTimerRef.current) {
        clearTimeout(bufferHideTimerRef.current);
      }

      if (bufferStallTimerRef.current) {
        clearTimeout(bufferStallTimerRef.current);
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
      void video.play().catch((error: unknown) => {
        // A rejected play() is usually the browser aborting a superseded request
        // (e.g. a quick pause/play) — only a genuine failure should blank the player.
        if (error instanceof DOMException && error.name === "AbortError") {
          return;
        }

        setFailed(true);
      });

      return;
    }

    video.pause();
  }, []);

  /** Clears the failure so the attach effect re-runs and the source is fetched again (`§4.4`). */
  const retry = useCallback(() => {
    setFailed(false);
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

    if (container.requestFullscreen) {
      await container.requestFullscreen();

      return;
    }

    // iPhone Safari has no element Fullscreen API; only the video element can go fullscreen.
    const video = videoRef.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
    video?.webkitEnterFullscreen?.();
  }, []);

  const togglePip = useCallback(async () => {
    const video = videoRef.current as
      | (HTMLVideoElement & { requestPictureInPicture?: () => Promise<unknown> })
      | null;
    const doc = document as Document & { exitPictureInPicture?: () => Promise<void>; pictureInPictureEnabled?: boolean };

    if (!video?.requestPictureInPicture || doc.pictureInPictureEnabled === false) {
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

  /** Position the seek tooltip from a pointer x against the bar's box. */
  const previewSeek = useCallback(
    (clientX: number, element: HTMLElement) => {
      const rect = element.getBoundingClientRect();
      if (rect.width <= 0 || duration <= 0) {
        return;
      }

      const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
      setSeekPreview({ ratio, label: formatClock(ratio * duration) });
    },
    [duration],
  );

  const handleSeekPointerMove = useCallback(
    (event: PointerEvent<HTMLDivElement>) => previewSeek(event.clientX, event.currentTarget),
    [previewSeek],
  );

  // Keyboard focus over the bar shows the current position's time, since there is no pointer.
  const handleSeekFocus = useCallback(() => {
    const ratio = duration > 0 ? Math.min(1, Math.max(0, currentTime / duration)) : 0;
    setSeekPreview({ ratio, label: formatClock(currentTime) });
  }, [currentTime, duration]);

  const handleKeyDown = useCallback(
    (event: KeyboardEvent<HTMLDivElement>) => {
      const key = event.key;
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName;

      // Let a focused button, slider or link keep its native keys (Space/Enter activate it,
      // arrows nudge a slider) — the container shortcuts only apply to the player surface.
      if (
        target?.isContentEditable ||
        tag === "BUTTON" ||
        tag === "A" ||
        tag === "INPUT" ||
        tag === "SELECT" ||
        tag === "TEXTAREA"
      ) {
        return;
      }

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
        setSelectedCaption((value) => (value === null ? preferredCaptionLanguage : null));

        return;
      }

      if (/^[0-9]$/.test(key)) {
        seekToRatio(Number(key) / 10);
      }
    },
    [
      preferredCaptionLanguage,
      seekBy,
      seekToRatio,
      setVolumeLevel,
      toggleFullscreen,
      toggleMute,
      togglePlay,
      volume,
    ],
  );

  if (source.kind === "unavailable") {
    return (
      <div className="relative aspect-video w-full overflow-hidden rounded-3xl border border-white/10 bg-black">
        <Image
          src={posterSrc}
          alt={title}
          fill
          sizes="(max-width: 1024px) 100vw, 42vw"
          className="object-cover opacity-30"
        />
        <div className="relative flex h-full items-center justify-center px-6 text-center">
          <div>
            <span className="material-symbols-outlined text-4xl text-on-surface-variant">
              movie_off
            </span>
            <p className="mt-2 text-sm text-on-surface-variant">{labels.unavailable}</p>
          </div>
        </div>
      </div>
    );
  }

  if (failed) {
    return (
      <div className="relative aspect-video w-full overflow-hidden rounded-3xl border border-white/10 bg-black">
        <Image
          src={posterSrc}
          alt={title}
          fill
          sizes="(max-width: 1024px) 100vw, 42vw"
          className="object-cover opacity-40"
        />
        <div className="relative flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
          <span className="material-symbols-outlined text-4xl text-on-surface-variant">error</span>
          <p className="text-sm text-on-surface-variant">{labels.playbackFailed}</p>
          <button
            type="button"
            onClick={retry}
            className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-bold text-on-primary-container"
          >
            <span className="material-symbols-outlined text-base">refresh</span>
            {labels.retry}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      tabIndex={compact ? -1 : 0}
      aria-label={`${title} player`}
      aria-busy={bufferVisible}
      onKeyDown={handleKeyDown}
      onPointerMove={revealChrome}
      onPointerLeave={() => playing && setChromeVisible(false)}
      onFocus={() => setFocusWithin(true)}
      onBlur={() => setFocusWithin(false)}
      className={
        compact
          ? // Hero backdrop: fill the positioned media column edge-to-edge, with no player chrome.
            "group absolute inset-0 h-full w-full overflow-hidden bg-black"
          : "group relative isolate aspect-video w-full scroll-mt-20 overflow-hidden rounded-3xl border border-white/10 bg-black focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
      }
    >
      {/* Default to `anonymous` so cross-origin posters on the public R2 image host load cleanly
          (R2 does not emit `Access-Control-Allow-Credentials`). When `hls.js` is active, segment
          credentials are scoped per-XHR in `xhrSetup`; only the native-HLS fallback switches the
          element to `use-credentials` right before assigning `video.src`. */}
      <video
        ref={videoRef}
        className={`h-full w-full bg-black motion-reduce:transition-none ${compact ? "object-cover" : ""}`}
        crossOrigin="anonymous"
        poster={posterSrc}
        preload="metadata"
        playsInline
        src={source.kind === "file" ? source.src : undefined}
        muted={muted}
        onClick={togglePlay}
        onDoubleClick={() => void toggleFullscreen()}
        onPlay={() => {
          qoe.intent(Date.now());
          setPlaying(true);

          if (startedRef.current) {
            return;
          }

          startedRef.current = true;
          emitPlaybackEvent({
            name: isSample ? "sample_start" : "playback_start",
            sessionId,
            episodeId,
          });

          if ((videoRef.current?.currentTime ?? 0) > 0) {
            emitPlaybackEvent({ name: "resume_success", sessionId, episodeId });
          }
        }}
        onPlaying={() => {
          qoe.playing(Date.now());
          setPlaying(true);
          hideBuffer();
        }}
        onPause={() => {
          qoe.paused();
          setPlaying(false);
        }}
        onTimeUpdate={handleTimeUpdate}
        onProgress={handleProgress}
        onLoadedMetadata={handleTimeUpdate}
        onWaiting={() => {
          qoe.waiting(Date.now());

          const now = Date.now();
          if (now - lastRebufferRef.current >= REBUFFER_REPORT_INTERVAL_MS) {
            lastRebufferRef.current = now;
            emitPlaybackEvent({ name: "rebuffer", sessionId, episodeId });
          }

          scheduleBuffer(seekingRef.current ? BUFFER_SEEK_DELAY_MS : BUFFER_SHOW_DELAY_MS);
        }}
        onStalled={() => scheduleBuffer(BUFFER_SHOW_DELAY_MS)}
        onSeeking={() => {
          seekingRef.current = true;
          scheduleBuffer(BUFFER_SEEK_DELAY_MS);
        }}
        onSeeked={() => {
          seekingRef.current = false;
          hideBuffer();
        }}
        onCanPlay={() => {
          setIntroReady(true);
          hideBuffer();
        }}
        onError={() => {
          hideBuffer();
          qoe.failure();
          emitPlaybackEvent({
            name: "playback_start_failure",
            sessionId,
            episodeId,
            properties: { engine: "file" },
          });
          setFailed(true);
        }}
        onEnded={() => {
          qoe.ended();
          hideBuffer();
          persist(duration, duration);
          writeServerProgress(duration, true);
          setShowNextUp(false);

          // Only the countdown auto-advances; a cancelled takeover and reduced motion wait for the
          // explicit "Play next" affordance on the end-card.
          if (nextUp && !nextUpCancelled && !reducedMotion) {
            emitPlaybackEvent({
              name: "brand_endcard_auto_advance",
              sessionId,
              episodeId,
              properties: { nextId: nextUp.id },
            });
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
            default={selectedCaption === track.language}
          />
        ))}
      </video>

      {/* D3 — the load-time brand sting. Sits above the scrim (z 24 > 20) until it fades. */}
      {!compact && (
        <BrandIntro ready={introReady} reducedMotion={reducedMotion} alt={labels.introAlt} />
      )}

      {/* S1 — buffering indicator. Compact animated brand ring only (matches Netflix iOS), never takes focus or pointer events. */}
      <div className="okkhor-buffer-scrim" data-visible={bufferVisible} aria-hidden="true">
        <div className="flex flex-col items-center gap-3">
          {/* The brand loader (M8) — an animated SVG, so it is deliberately not routed through
              next/image (the optimizer would strip the embedded animation). */}
          {/* eslint-disable-next-line @next/next/no-img-element -- decorative animated brand SVG */}
          <img
            src="/brand/okkhor-loader.svg"
            alt=""
            width={44}
            height={44}
            className="okkhor-buffer-ring"
          />
          {stalled && (
            <p className="okkhor-buffer-label text-white/85">{labels.stalled}</p>
          )}
        </div>
      </div>
      <p role="status" aria-live="polite" className="sr-only">
        {bufferVisible ? (stalled ? labels.stalled : labels.buffering) : ""}
      </p>

      {!compact && <BrandWatermark />}

      {/* The compact backdrop's sole control (`showMuteControl`): an autoplaying billboard must let
          the visitor silence it, and the full player's own mute button lives in the bar below —
          which `compact` never renders. */}
      {compact && showMuteControl && (
        <button
          type="button"
          onClick={toggleMute}
          aria-label={muted ? labels.unmute : labels.mute}
          className="absolute right-3 top-3 z-30 inline-flex h-11 w-11 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-sm transition-colors hover:bg-black/80 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        >
          <span className="material-symbols-outlined text-lg">
            {muted ? "volume_off" : "volume_up"}
          </span>
        </button>
      )}

      {!compact && (
        <div
          data-testid="player-chrome"
          className={`pointer-events-none absolute inset-0 z-10 flex flex-col justify-between transition-opacity ${
            chromeShown ? "opacity-100" : "opacity-0"
          }`}
        >
          <div className="flex shrink-0 items-center gap-2 bg-gradient-to-b from-black/80 to-transparent px-2.5 py-1.5 sm:p-4">
            <Link
              href="/archive"
              className={`pointer-events-auto ${CONTROL_CLASS}`}
              aria-label={labels.backToWatch}
            >
              <span className="material-symbols-outlined">arrow_back</span>
            </Link>
            {/* eslint-disable-next-line @next/next/no-img-element -- compact brand monogram in player bar */}
            <img
              alt=""
              aria-hidden="true"
              className="hidden sm:block h-5 w-5 shrink-0 opacity-90"
              height={20}
              src="/brand/okkhor-mark-reverse.svg"
              width={20}
            />
            <p className="hidden sm:block min-w-0 flex-1 truncate text-sm font-bold text-white sm:text-base">
              {title}
            </p>
          </div>

          <div
            className={`flex min-h-0 flex-1 items-center justify-center gap-3 transition-opacity sm:gap-6 ${
              bufferVisible || !introReady ? "opacity-0" : "opacity-100"
            }`}
          >
            <button
              type="button"
              onClick={() => seekBy(-10)}
              aria-label={labels.rewind}
              className={`pointer-events-auto ${CONTROL_CLASS}`}
            >
              <span className="material-symbols-outlined">replay_10</span>
            </button>
            <button
              type="button"
              onClick={togglePlay}
              aria-label={playing ? labels.pause : labels.play}
              className={`pointer-events-auto inline-flex h-12 w-12 sm:h-16 sm:w-16 ${CONTROL_BASE_CLASS}`}
            >
              <span className="material-symbols-outlined text-2xl sm:text-3xl">
                {playing ? "pause" : "play_arrow"}
              </span>
            </button>
            <button
              type="button"
              onClick={() => seekBy(10)}
              aria-label={labels.forward}
              className={`pointer-events-auto ${CONTROL_CLASS}`}
            >
              <span className="material-symbols-outlined">forward_10</span>
            </button>
          </div>

          <div className="pointer-events-auto shrink-0 bg-gradient-to-t from-black/85 to-transparent px-2.5 pt-1 pb-1.5 sm:p-4">
            <div
              className="relative h-7 w-full sm:h-11"
              onPointerMove={handleSeekPointerMove}
              onPointerLeave={() => setSeekPreview(null)}
              onFocus={handleSeekFocus}
              onBlur={() => setSeekPreview(null)}
            >
              {/* The buffered range and played progress sit behind the transparent range input. */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 overflow-hidden rounded-full bg-white/20"
              >
                <div
                  className="okkhor-seek-buffered absolute inset-y-0 left-0 rounded-full bg-white/35"
                  style={{ width: `${bufferedRatio * 100}%` }}
                />
                <div
                  className="absolute inset-y-0 left-0 rounded-full bg-primary"
                  style={{
                    width: `${(duration > 0 ? Math.min(1, currentTime / duration) : 0) * 100}%`,
                  }}
                />
              </div>

              <input
                type="range"
                name="seek"
                aria-label={labels.seek}
                aria-valuetext={`${formatClock(currentTime)} of ${formatClock(duration)}`}
                min={0}
                max={duration || 0}
                step="any"
                value={currentTime}
                onChange={handleScrub}
                className="relative h-7 w-full scroll-mt-20 cursor-pointer appearance-none bg-transparent sm:h-11"
              />

              {seekPreview && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -top-8 -translate-x-1/2 rounded-md bg-black/90 px-2 py-0.5 text-[11px] font-bold tabular-nums text-white"
                  style={{ left: `${seekPreview.ratio * 100}%` }}
                >
                  {seekPreview.label}
                </div>
              )}
            </div>

            <div className="relative flex items-center gap-1 sm:gap-2">
              <button
                type="button"
                onClick={togglePlay}
                aria-label={playing ? labels.pause : labels.play}
                className={CONTROL_CLASS}
              >
                <span className="material-symbols-outlined">
                  {playing ? "pause" : "play_arrow"}
                </span>
              </button>

              <span className="mr-1 whitespace-nowrap text-[11px] font-bold tabular-nums text-white/85 sm:text-xs">
                {formatClock(currentTime)} / {formatClock(duration)}
              </span>

              <button
                type="button"
                onClick={toggleMute}
                aria-label={muted ? labels.unmute : labels.mute}
                className={CONTROL_CLASS}
              >
                <span className="material-symbols-outlined">
                  {muted ? "volume_off" : "volume_up"}
                </span>
              </button>

              <input
                type="range"
                name="volume"
                aria-label={labels.volume}
                min={0}
                max={1}
                step={0.05}
                value={muted ? 0 : volume}
                onChange={(event) => setVolumeLevel(Number(event.target.value))}
                className="hidden h-11 w-24 cursor-pointer appearance-none bg-transparent accent-primary sm:block"
              />

              <PlayerMenu
                id="speed"
                triggerLabel={labels.playbackSpeed}
                triggerContent={`${rate}×`}
                options={PLAYBACK_RATES.map((option) => ({
                  value: String(option),
                  label: `${option}×`,
                  selected: rate === option,
                }))}
                onSelect={(value) => changeRate(Number(value))}
                open={menu === "speed"}
                onOpenChange={(next) => setMenu(next ? "speed" : "none")}
                align="right"
                triggerClassName="hidden h-11 items-center rounded-full px-3 text-xs font-bold text-white/90 hover:bg-white/15 sm:inline-flex"
              />

              <PlayerMenu
                id="captions"
                triggerLabel={captions.length > 0 ? labels.captions : labels.captionsUnavailable}
                triggerContent={
                  <span className="material-symbols-outlined">
                    {selectedCaption ? "subtitles" : "subtitles_off"}
                  </span>
                }
                options={[
                  ...captions.map((track) => ({
                    value: track.language,
                    label: track.label,
                    selected: selectedCaption === track.language,
                  })),
                  { value: "off", label: labels.captionsOff, selected: selectedCaption === null },
                ]}
                onSelect={(value) => setSelectedCaption(value === "off" ? null : value)}
                open={menu === "captions"}
                onOpenChange={(next) => setMenu(next ? "captions" : "none")}
                align="right"
                disabled={captions.length === 0}
                triggerClassName={CONTROL_CLASS}
              />

              <div className="flex-1" />

              {source.kind === "hls" && (
                <button
                  type="button"
                  onClick={() => setDataSaver((value) => !value)}
                  aria-pressed={dataSaver}
                  aria-label={labels.dataSaver}
                  title={labels.dataSaver}
                  className={CONTROL_CLASS}
                >
                  <span className="material-symbols-outlined">
                    {dataSaver ? "signal_cellular_alt_1_bar" : "signal_cellular_alt"}
                  </span>
                </button>
              )}

              {pipSupported && (<button
                type="button"
                onClick={() => void togglePip()}
                aria-label={labels.pictureInPicture}
                className={`inline-flex h-11 w-11 ${CONTROL_BASE_CLASS}`}
              >
                <span className="material-symbols-outlined">picture_in_picture_alt</span>
              </button>)}

              <button
                type="button"
                onClick={() => void toggleFullscreen()}
                aria-label={labels.fullscreen}
                className={CONTROL_CLASS}
              >
                <span className="material-symbols-outlined">fullscreen</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {!compact && showNextUp && nextUp && !nextUpCancelled && (
        <BrandEndcard
          nextUp={nextUp}
          secondsLeft={nextCountdown}
          reducedMotion={reducedMotion}
          labels={{
            title: labels.nextUp,
            nextIn: labels.nextIn,
            playNext: labels.playNext,
            cancel: labels.cancelAutoAdvance,
          }}
          onCancel={() => setNextUpCancelled(true)}
        />
      )}

      {/* D5 — the concurrency refusal (`§4.5-2`): the tier's cap is reached, so the member picks a
          stream to stop. Stops the chosen stream, then retries admission. */}
      {concurrency !== null && (
        <div
          role="alertdialog"
          aria-modal="true"
          aria-label={labels.tooManyDevices}
          className="absolute inset-0 z-30 flex items-center justify-center bg-black/80 p-4 text-center"
        >
          <div className="w-full max-w-sm rounded-2xl border border-outline-variant/25 bg-surface-container p-5">
            <span className="material-symbols-outlined text-3xl text-on-surface-variant">
              devices
            </span>
            <p className="mt-2 text-sm font-bold text-on-surface">{labels.tooManyDevices}</p>
            <p className="mt-1 text-xs text-on-surface-variant">{labels.tooManyDevicesBody}</p>

            {concurrency.length > 0 && (
              <ul className="mt-3 flex flex-col gap-2">
                {concurrency.map((stream, index) => (
                  <li
                    key={stream.id}
                    className="flex items-center justify-between gap-2 rounded-xl bg-surface-container-high px-3 py-2"
                  >
                    <span className="text-xs text-on-surface-variant">
                      {labels.anotherDevice} {index + 1}
                    </span>
                    <button
                      type="button"
                      onClick={() => void stopStream(stream.id)}
                      className="rounded-lg bg-primary px-3 py-1 text-xs font-bold text-on-primary-container"
                    >
                      {labels.stopStream}
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <button
              type="button"
              onClick={() => void admitStream()}
              className="mt-3 inline-flex items-center gap-1.5 rounded-xl border border-outline-variant/25 px-4 py-2 text-xs font-bold text-on-surface transition-colors hover:border-primary"
            >
              <span className="material-symbols-outlined text-base">refresh</span>
              {labels.tryAgain}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
