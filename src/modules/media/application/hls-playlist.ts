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

/** The highest variant a free sample exposes (hybrid spec D4): the paid 1080p rung is withheld. */
export const FREE_SAMPLE_MAX_HEIGHT = 720;

const STREAM_INF = /^#EXT-X-STREAM-INF:/i;
const RESOLUTION = /RESOLUTION=(\d+)x(\d+)/i;

export type FilterHlsVariantsResult = {
  playlist: string;
  /** The variant URIs withheld because their resolution exceeded the cap. */
  removed: string[];
};

/**
 * Withholds every `#EXT-X-STREAM-INF` variant taller than `maxHeight` from a master playlist (hybrid
 * spec D4, `§6.5`): a free sample on the R2 lane never advertises the paid 1080p rung. The variant's
 * URI line — the line after the tag — is removed with the tag. A tag whose `RESOLUTION` is absent is
 * kept, so the filter only ever removes a variant it can measure; it is a text transform, so the
 * caller runs it **before** `rewriteHlsPlaylist` and the signer's "URIs only" contract is untouched.
 */
export function filterHlsVariants(playlist: string, maxHeight: number): FilterHlsVariantsResult {
  const lines = playlist.split("\n");
  const kept: string[] = [];
  const removed: string[] = [];
  let skipNextUri = false;

  for (const line of lines) {
    if (skipNextUri) {
      skipNextUri = false;

      if (isUriLine(line)) {
        removed.push(line.trim());
        continue;
      }
    }

    if (STREAM_INF.test(line)) {
      const match = RESOLUTION.exec(line);

      if (match && Number.parseInt(match[2], 10) > maxHeight) {
        skipNextUri = true;
        continue;
      }
    }

    kept.push(line);
  }

  return { playlist: kept.join("\n"), removed };
}
