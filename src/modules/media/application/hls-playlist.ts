/** The `videoProvider` key an episode carries once its HLS ladder is published (`§4.3`). */
export const HLS_VIDEO_PROVIDER = "hls";

/** Turns a storage key into a short-lived absolute URL. */
export type PlaylistSigner = (key: string) => Promise<string>;

export type RewriteHlsPlaylistInput = {
  playlist: string;
  /** The storage-key prefix the playlist's relative URIs resolve against (the playlist's directory). */
  basePrefix: string;
  sign: PlaylistSigner;
};

/** A URI that failed to sign and was removed from the rewritten playlist (`D4`). */
export type DroppedHlsUri = { key: string; error: string };

export type RewriteHlsPlaylistResult = {
  playlist: string;
  /** URIs that failed to sign and were removed from the output. */
  dropped: DroppedHlsUri[];
  /** URIs that signed successfully (the survivor count). */
  kept: number;
};

const ABSOLUTE_URI = /^[a-z][a-z0-9+.-]*:\/\//i;
const URI_ATTRIBUTE = /URI="([^"]*)"/g;

/** Joins the base prefix with a relative URI, or `undefined` when the URI is already absolute. */
function resolveKey(basePrefix: string, uri: string): string | undefined {
  if (ABSOLUTE_URI.test(uri)) {
    return undefined;
  }

  const prefix = basePrefix.endsWith("/") ? basePrefix.slice(0, -1) : basePrefix;
  const relative = uri.startsWith("/") ? uri.slice(1) : uri;

  return `${prefix}/${relative}`;
}

function isUriLine(line: string): boolean {
  const trimmed = line.trim();

  return trimmed.length > 0 && !trimmed.startsWith("#");
}

/** Signs each `URI="…"` attribute inside a tag line, tolerating a per-attribute failure. */
async function rewriteUriAttributes(
  line: string,
  basePrefix: string,
  sign: PlaylistSigner,
  dropped: DroppedHlsUri[],
): Promise<{ line: string; kept: number }> {
  let result = "";
  let lastIndex = 0;
  let kept = 0;
  let match: RegExpExecArray | null;

  URI_ATTRIBUTE.lastIndex = 0;

  while ((match = URI_ATTRIBUTE.exec(line)) !== null) {
    const key = resolveKey(basePrefix, match[1]);
    let replacement = match[0];

    if (key) {
      try {
        replacement = `URI="${await sign(key)}"`;
        kept += 1;
      } catch (error) {
        dropped.push({ key, error: error instanceof Error ? error.message : String(error) });
        replacement = "";
      }
    }

    result += line.slice(lastIndex, match.index) + replacement;
    lastIndex = match.index + match[0].length;
  }

  return { line: result + line.slice(lastIndex), kept };
}

/**
 * Rewrites an HLS master/variant playlist so every relative URI becomes a short-lived signed R2 GET
 * URL. Comments, tags, and already-absolute URIs pass through unchanged; the HLS structure is never
 * altered — only the URIs are brokered (`§4.2`). A URI that fails to sign is dropped (`D4`), so one
 * transient presign failure cannot take the whole playlist offline.
 */
export async function rewriteHlsPlaylist({
  playlist,
  basePrefix,
  sign,
}: RewriteHlsPlaylistInput): Promise<RewriteHlsPlaylistResult> {
  const lines = playlist.split("\n");
  const rewritten: string[] = [];
  const dropped: DroppedHlsUri[] = [];
  let kept = 0;

  for (const line of lines) {
    if (line.includes('URI="')) {
      const result = await rewriteUriAttributes(line, basePrefix, sign, dropped);
      rewritten.push(result.line);
      kept += result.kept;
      continue;
    }

    if (!isUriLine(line)) {
      rewritten.push(line);
      continue;
    }

    const key = resolveKey(basePrefix, line.trim());

    if (!key) {
      rewritten.push(line);
      continue;
    }

    try {
      rewritten.push(await sign(key));
      kept += 1;
    } catch (error) {
      dropped.push({ key, error: error instanceof Error ? error.message : String(error) });
    }
  }

  return { playlist: rewritten.join("\n"), dropped, kept };
}
