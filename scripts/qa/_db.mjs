#!/usr/bin/env node
// Shared Postgres connection helper for the scripts under scripts/qa/.
//
// Resolves the target from MIGRATION_DATABASE_URL (owner — used for seeding) or DATABASE_URL,
// applies TLS only for remote hosts, and prints which environment was hit so a mis-targeted run is
// obvious. This guards the classic trap: a plain `npm run …` loads `.env.local` and silently points
// at the local Docker DB, so the DB-touching QA scripts must run through Doppler, e.g.
//
//   doppler run --project okkhor --config stg -- npm run qa:counts
import pg from "pg";

const { Client } = pg;

export function resolveDatabaseUrl() {
  const url = process.env.MIGRATION_DATABASE_URL || process.env.DATABASE_URL;

  if (!url) {
    throw new Error(
      "No database URL. Set MIGRATION_DATABASE_URL or DATABASE_URL, " +
        "or run via `doppler run --project okkhor --config stg -- …`.",
    );
  }

  return url;
}

function hostOf(url) {
  try {
    return new URL(url).hostname;
  } catch {
    return "";
  }
}

export function isLocalUrl(url) {
  const host = hostOf(url);
  return host === "127.0.0.1" || host === "localhost";
}

export function targetLabel(url) {
  const host = hostOf(url);

  if (!host) {
    return "unknown (unparseable URL)";
  }
  if (host.includes("supabase.com")) {
    return `remote-supabase (${host})`;
  }
  if (isLocalUrl(url)) {
    return `local (${host})`;
  }
  return `remote (${host})`;
}

/** Connects and returns `{ client, url, label }`, printing the resolved target first. */
export async function connect() {
  const url = resolveDatabaseUrl();
  const label = targetLabel(url);
  const client = new Client({
    connectionString: url,
    ssl: isLocalUrl(url) ? undefined : { rejectUnauthorized: false },
  });

  await client.connect();
  console.log(`db target: ${label}`);

  return { client, url, label };
}
