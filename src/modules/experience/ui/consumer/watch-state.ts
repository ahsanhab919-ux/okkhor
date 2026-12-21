/**
 * Device-local watch state, keyed to match the existing `okkhor-release-reminders-v1` convention.
 * Every reader tolerates absent, malformed or unavailable storage so a server render and a browser
 * with storage disabled both degrade to "no local state" instead of throwing.
 */

export const WATCH_PROGRESS_KEY = "okkhor-watch-progress-v1";
export const UP_NEXT_KEY = "okkhor-up-next-v1";
export const OFFLINE_KEY = "okkhor-offline-v1";
export const HELPFUL_KEY = "okkhor-helpful-v1";

/** A title counts as finished once this share of its runtime has played. */
export const COMPLETION_RATIO = 0.95;

/** The resume position stored for one title on this device. */
export type WatchProgressEntry = {
  positionSeconds: number;
  durationSeconds: number;
  updatedAt: string;
};

export type WatchProgressMap = Record<string, WatchProgressEntry>;

function storage(): Storage | null {
  if (typeof window === "undefined") {
    return null;
  }

  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function readJson(key: string): unknown {
  const store = storage();
  if (!store) {
    return null;
  }

  const raw = store.getItem(key);
  if (!raw) {
    return null;
  }

  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown): void {
  const store = storage();
  if (!store) {
    return;
  }

  try {
    store.setItem(key, JSON.stringify(value));
  } catch {
    // A full or disabled quota must never interrupt playback.
  }
}

/** True when a stored position is worth offering to resume. */
export function isResumable(entry: WatchProgressEntry | undefined): boolean {
  if (!entry) {
    return false;
  }

  if (entry.positionSeconds <= 0 || entry.durationSeconds <= 0) {
    return false;
  }

  return entry.positionSeconds < entry.durationSeconds * COMPLETION_RATIO;
}

export function readWatchProgress(): WatchProgressMap {
  const raw = readJson(WATCH_PROGRESS_KEY);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return {};
  }

  const result: WatchProgressMap = {};

  for (const [id, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!value || typeof value !== "object") {
      continue;
    }

    const entry = value as Record<string, unknown>;
    if (
      typeof entry.positionSeconds === "number" &&
      typeof entry.durationSeconds === "number" &&
      typeof entry.updatedAt === "string"
    ) {
      result[id] = {
        positionSeconds: entry.positionSeconds,
        durationSeconds: entry.durationSeconds,
        updatedAt: entry.updatedAt,
      };
    }
  }

  return result;
}

export function writeWatchProgress(
  id: string,
  positionSeconds: number,
  durationSeconds: number,
): void {
  if (!id || durationSeconds <= 0) {
    return;
  }

  const map = readWatchProgress();
  map[id] = {
    positionSeconds: Math.max(0, Math.min(positionSeconds, durationSeconds)),
    durationSeconds,
    updatedAt: new Date().toISOString(),
  };

  writeJson(WATCH_PROGRESS_KEY, map);
}

export function clearWatchProgress(id: string): void {
  const map = readWatchProgress();
  if (!(id in map)) {
    return;
  }

  delete map[id];
  writeJson(WATCH_PROGRESS_KEY, map);
}

function readIdList(key: string): string[] {
  const raw = readJson(key);
  if (!Array.isArray(raw)) {
    return [];
  }

  return raw.filter((value): value is string => typeof value === "string");
}

export function readUpNext(): string[] {
  return readIdList(UP_NEXT_KEY);
}

export function writeUpNext(ids: string[]): void {
  writeJson(UP_NEXT_KEY, ids);
}

export function readOffline(): string[] {
  return readIdList(OFFLINE_KEY);
}

export function writeOffline(ids: string[]): void {
  writeJson(OFFLINE_KEY, ids);
}

export function readHelpful(): string[] {
  return readIdList(HELPFUL_KEY);
}

export function writeHelpful(ids: string[]): void {
  writeJson(HELPFUL_KEY, ids);
}
