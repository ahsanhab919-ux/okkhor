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

/** Signs each `URI="…"` attribute inside a tag line (e.g. `EXT-X-MEDIA` audio renditions). */
async function rewriteUriAttributes(
  line: string,
  basePrefix: string,
  sign: PlaylistSigner,
): Promise<string> {
  let result = "";
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  URI_ATTRIBUTE.lastIndex = 0;

  while ((match = URI_ATTRIBUTE.exec(line)) !== null) {
    const key = resolveKey(basePrefix, match[1]);
    const replacement = key ? `URI="${await sign(key)}"` : match[0];

    result += line.slice(lastIndex, match.index) + replacement;
    lastIndex = match.index + match[0].length;
  }

  return result + line.slice(lastIndex);
}

/**
 * Rewrites an HLS master playlist so every relative variant/rendition URI becomes a short-lived
 * signed R2 GET URL. Comments, tags, and already-absolute URIs pass through unchanged; the HLS
 * structure is never altered — only the URIs are brokered (`§4.2`).
 */
export async function rewriteHlsPlaylist({
  playlist,
  basePrefix,
  sign,
}: RewriteHlsPlaylistInput): Promise<string> {
  const lines = playlist.split("\n");
  const rewritten: string[] = [];

  for (const line of lines) {
    if (line.includes('URI="')) {
      rewritten.push(await rewriteUriAttributes(line, basePrefix, sign));
      continue;
    }

    if (!isUriLine(line)) {
      rewritten.push(line);
      continue;
    }

    const key = resolveKey(basePrefix, line.trim());
    rewritten.push(key ? await sign(key) : line);
  }

  return rewritten.join("\n");
}
