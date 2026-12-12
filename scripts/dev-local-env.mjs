/**
 * Parses `supabase status --output env` and decides which local Supabase client
 * settings are still missing from `.env.local`. Existing local values win.
 */

export function parseStatusEnv(text) {
  const parsed = {};

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) {
      continue;
    }

    const separator = line.indexOf("=");
    if (separator === -1) {
      continue;
    }

    const key = line.slice(0, separator).trim();
    let value = line.slice(separator + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    if (key) {
      parsed[key] = value;
    }
  }

  return parsed;
}

/**
 * Node does not run `.cmd` shims such as `npx.cmd` unless the shell is enabled.
 * Windows local start therefore uses the shell. Other platforms keep a direct spawn.
 */
export function commandShell(platform = process.platform) {
  return platform === "win32";
}

export function missingLocalSupabaseEnv(existing, status) {
  const missing = {};
  const secret = status.SECRET_KEY || status.SERVICE_ROLE_KEY;

  if (!existing.SUPABASE_URL && status.API_URL) {
    missing.SUPABASE_URL = status.API_URL;
  }

  if (!existing.SUPABASE_SECRET_KEY && secret) {
    missing.SUPABASE_SECRET_KEY = secret;
  }

  return missing;
}
