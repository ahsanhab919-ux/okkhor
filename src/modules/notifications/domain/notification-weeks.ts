const MILLISECONDS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * The ISO-8601 week identity of an instant, as `YYYY-Www` (e.g. `2026-W48`).
 *
 * The ISO week rule (`weekly-roundups-slice.md` §5, §9.1): **week 1 is the week that contains the
 * first Thursday of the year**, weeks start on Monday, and the leading week number is zero-padded to
 * two digits. This means the year in the key is the **ISO week-year**, which may differ from the
 * calendar year near a January boundary — a late-December date can belong to week 1 of the *next*
 * year (e.g. `2025-12-29` → `2026-W01`), and an early-January date can belong to the last week of
 * the *previous* year (`2027-01-01` → `2026-W53`). Two producer runs either side of the boundary
 * therefore never share or split a week.
 *
 * It works in UTC so the same instant yields the same key regardless of the process timezone, and it
 * is pure — no I/O, no `Date.now()`. The `weekKey` it returns becomes the digest's `dedupeKey`
 * (`weekly_roundup:<weekKey>`), which the existing `(recipient_id, dedupe_key)` unique index turns
 * into "at most one digest per member per ISO week".
 */
export function isoWeekKey(instant: Date): string {
  // Normalise to the UTC midnight of the instant's calendar day, so the arithmetic is whole-day.
  const day = new Date(Date.UTC(instant.getUTCFullYear(), instant.getUTCMonth(), instant.getUTCDate()));

  // ISO weekday: Monday = 1 … Sunday = 7 (`getUTCDay()` returns Sunday = 0).
  const isoWeekday = day.getUTCDay() === 0 ? 7 : day.getUTCDay();

  // Move to that ISO week's Thursday — the day that deterministically names the ISO week-year.
  day.setUTCDate(day.getUTCDate() + 4 - isoWeekday);

  const isoYear = day.getUTCFullYear();
  const yearStart = new Date(Date.UTC(isoYear, 0, 1));
  const week = Math.ceil(((day.getTime() - yearStart.getTime()) / MILLISECONDS_PER_DAY + 1) / 7);

  return `${isoYear}-W${String(week).padStart(2, "0")}`;
}
