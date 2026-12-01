// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";

import {
  COMPLETION_RATIO,
  OFFLINE_KEY,
  UP_NEXT_KEY,
  WATCH_PROGRESS_KEY,
  clearWatchProgress,
  isResumable,
  readOffline,
  readUpNext,
  readWatchProgress,
  writeOffline,
  writeUpNext,
  writeWatchProgress,
} from "@/src/modules/experience/ui/consumer/watch-state";

describe("device-local watch state", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("reports empty state before this device has watched anything", () => {
    expect(readWatchProgress()).toEqual({});
    expect(readUpNext()).toEqual([]);
    expect(readOffline()).toEqual([]);
  });

  it("records a resume position under the versioned progress key", () => {
    writeWatchProgress("ep-1", 120, 600);

    const stored = JSON.parse(window.localStorage.getItem(WATCH_PROGRESS_KEY) ?? "{}");

    expect(stored["ep-1"].positionSeconds).toBe(120);
    expect(stored["ep-1"].durationSeconds).toBe(600);
    expect(typeof stored["ep-1"].updatedAt).toBe("string");
  });

  it("clamps a playhead to the runtime", () => {
    writeWatchProgress("ep-1", 900, 600);

    expect(readWatchProgress()["ep-1"].positionSeconds).toBe(600);
  });

  it("removes a stored position", () => {
    writeWatchProgress("ep-1", 120, 600);
    clearWatchProgress("ep-1");

    expect(readWatchProgress()).toEqual({});
  });

  it("refuses to resume a playhead past the completion ratio", () => {
    const finished = { positionSeconds: 600 * COMPLETION_RATIO, durationSeconds: 600, updatedAt: "x" };
    const partial = { positionSeconds: 100, durationSeconds: 600, updatedAt: "x" };

    expect(isResumable(finished)).toBe(false);
    expect(isResumable(partial)).toBe(true);
    expect(isResumable(undefined)).toBe(false);
  });

  it("ignores progress that is not valid JSON", () => {
    window.localStorage.setItem(WATCH_PROGRESS_KEY, "{not json");

    expect(readWatchProgress()).toEqual({});
  });

  it("round-trips the up next queue", () => {
    writeUpNext(["a", "b"]);

    expect(JSON.parse(window.localStorage.getItem(UP_NEXT_KEY) ?? "[]")).toEqual(["a", "b"]);
    expect(readUpNext()).toEqual(["a", "b"]);
  });

  it("round-trips the offline list and drops non-string entries", () => {
    window.localStorage.setItem(OFFLINE_KEY, JSON.stringify(["a", 7, null, "b"]));

    expect(readOffline()).toEqual(["a", "b"]);

    writeOffline(["c"]);

    expect(readOffline()).toEqual(["c"]);
  });
});
