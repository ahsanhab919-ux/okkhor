/**
 * Normalises a `timestamptz` column value to an ISO-8601 string.
 *
 * node-postgres returns a JS `Date` for `timestamptz` columns, while older `text` timestamp
 * columns return the stored string. Accepting both keeps the repository mapping layer stable
 * before and after the `text` → `timestamptz` type change.
 */
export function toIso(value: Date | string | null | undefined): string | undefined {
  if (value === null || value === undefined) {
    return undefined;
  }

  return value instanceof Date ? value.toISOString() : value;
}

export function toIsoRequired(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : value;
}
