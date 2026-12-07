/**
 * Device-local study notes, keyed by title id and stored under the `okkhor-` convention. Every
 * reader tolerates absent, malformed or unavailable storage so a server render and a browser with
 * storage disabled both degrade to "no notes" instead of throwing — the same contract as
 * `watch-state.ts`.
 */

export const WATCH_NOTES_KEY = "okkhor-study-notes-v1";

export type StudyNote = { id: string; text: string; createdAt: string };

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

function isStudyNote(value: unknown): value is StudyNote {
  if (!value || typeof value !== "object") {
    return false;
  }

  const note = value as Record<string, unknown>;

  return (
    typeof note.id === "string" &&
    typeof note.text === "string" &&
    typeof note.createdAt === "string"
  );
}

function readAll(): Record<string, StudyNote[]> {
  const store = storage();
  if (!store) {
    return {};
  }

  const raw = store.getItem(WATCH_NOTES_KEY);
  if (!raw) {
    return {};
  }

  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }

    const result: Record<string, StudyNote[]> = {};

    for (const [titleId, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (Array.isArray(value)) {
        result[titleId] = value.filter(isStudyNote);
      }
    }

    return result;
  } catch {
    return {};
  }
}

function writeAll(map: Record<string, StudyNote[]>): void {
  const store = storage();
  if (!store) {
    return;
  }

  try {
    store.setItem(WATCH_NOTES_KEY, JSON.stringify(map));
  } catch {
    // A full or disabled quota must never interrupt reading.
  }
}

export function readStudyNotes(titleId: string): StudyNote[] {
  if (!titleId) {
    return [];
  }

  return readAll()[titleId] ?? [];
}

export function writeStudyNotes(titleId: string, notes: StudyNote[]): void {
  if (!titleId) {
    return;
  }

  const map = readAll();
  map[titleId] = notes.filter(isStudyNote);
  writeAll(map);
}

export function addStudyNote(titleId: string, text: string): StudyNote[] {
  const existing = readStudyNotes(titleId);
  const trimmed = text.trim();

  if (!titleId || !trimmed) {
    return existing;
  }

  const note: StudyNote = {
    id: `note-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    text: trimmed,
    createdAt: new Date().toISOString(),
  };

  const notes = [note, ...existing];
  writeStudyNotes(titleId, notes);

  return notes;
}

export function removeStudyNote(titleId: string, noteId: string): StudyNote[] {
  const notes = readStudyNotes(titleId).filter((note) => note.id !== noteId);
  writeStudyNotes(titleId, notes);

  return notes;
}
