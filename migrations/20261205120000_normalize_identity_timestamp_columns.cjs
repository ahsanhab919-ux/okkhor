// D1 (roadmap §4): the email-first identity tables (20261204120000 / 20261204130000) added their
// `*_at` columns as ISO-8601 `text`, which pre-dates and so escapes the earlier
// `20261203180000_normalize_timestamp_columns` pass. Convert them to `timestamptz` so string
// ordering is chronological ordering and range/time arithmetic is safe. `NULLIF(col, '')` guards
// against legacy empty strings, which `::timestamptz` would reject. The repository already maps
// both `Date` and `string` through `toIso`/`toIsoRequired`, so this change is safe to apply
// independently of the code deploy.

exports.shorthands = undefined;

// The live audit of okkhor-qa: the nine `*_at` columns still stored as text.
const COLUMNS = {
  auth_devices: ["created_at", "last_seen_at"],
  auth_sessions: ["last_seen_at", "rotated_at"],
  auth_users: ["email_verified_at", "phone_verified_at"],
  auth_verification_codes: ["created_at", "expires_at", "used_at"],
};

exports.up = (pgm) => {
  for (const [table, columns] of Object.entries(COLUMNS)) {
    for (const column of columns) {
      pgm.sql(
        `ALTER TABLE public."${table}"
           ALTER COLUMN "${column}" TYPE timestamptz
           USING NULLIF("${column}", '')::timestamptz;`,
      );
    }
  }
};

exports.down = (pgm) => {
  for (const [table, columns] of Object.entries(COLUMNS)) {
    for (const column of columns) {
      pgm.sql(
        `ALTER TABLE public."${table}"
           ALTER COLUMN "${column}" TYPE text
           USING to_char("${column}" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');`,
      );
    }
  }
};
