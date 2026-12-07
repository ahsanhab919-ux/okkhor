// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";

import {
  WATCH_NOTES_KEY,
  addStudyNote,
  readStudyNotes,
  removeStudyNote,
  writeStudyNotes,
} from "@/src/modules/experience/ui/consumer/watch-notes";

describe("device-local study notes", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("reports no notes before anything is saved", () => {
    expect(readStudyNotes("item-1")).toEqual([]);
  });

  it("saves a note under the versioned key, keyed by title id", () => {
    const notes = addStudyNote("item-1", "  Hadley cells drive the trade winds  ");

    expect(notes).toHaveLength(1);
    expect(notes[0].text).toBe("Hadley cells drive the trade winds");
    expect(typeof notes[0].createdAt).toBe("string");

    const stored = JSON.parse(window.localStorage.getItem(WATCH_NOTES_KEY) ?? "{}");
    expect(stored["item-1"]).toHaveLength(1);
    expect(readStudyNotes("item-1")).toEqual(notes);
    // A different title keeps its own notes.
    expect(readStudyNotes("item-2")).toEqual([]);
  });

  it("ignores an empty draft", () => {
    expect(addStudyNote("item-1", "   ")).toEqual([]);
    expect(readStudyNotes("item-1")).toEqual([]);
  });

  it("removes a saved note", () => {
    const [note] = addStudyNote("item-1", "first");

    const remaining = removeStudyNote("item-1", note.id);

    expect(remaining).toEqual([]);
    expect(readStudyNotes("item-1")).toEqual([]);
  });

  it("round-trips an explicitly written list", () => {
    writeStudyNotes("item-1", [{ id: "n1", text: "a", createdAt: "2026-01-01T00:00:00.000Z" }]);

    expect(readStudyNotes("item-1")).toHaveLength(1);
  });

  it("ignores a payload that is not valid JSON", () => {
    window.localStorage.setItem(WATCH_NOTES_KEY, "{not json");

    expect(readStudyNotes("item-1")).toEqual([]);
  });

  it("drops entries that are not shaped like a note", () => {
    window.localStorage.setItem(
      WATCH_NOTES_KEY,
      JSON.stringify({ "item-1": [{ id: "n1", text: "ok", createdAt: "x" }, 7, { id: "n2" }] }),
    );

    expect(readStudyNotes("item-1")).toEqual([{ id: "n1", text: "ok", createdAt: "x" }]);
  });

  it("returns empty for a truthy non-object payload", () => {
    window.localStorage.setItem(WATCH_NOTES_KEY, JSON.stringify(["nope"]));

    expect(readStudyNotes("item-1")).toEqual([]);
  });
});
