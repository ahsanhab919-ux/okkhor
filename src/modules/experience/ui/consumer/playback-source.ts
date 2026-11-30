/**
 * The single place that knows how a stored `videoProvider` maps to a browser-playable source.
 * Any future streaming adapter is added here and nowhere else.
 */
export type PlaybackSource = { kind: "file"; src: string } | { kind: "unavailable" };

export function resolvePlaybackSource(episode: {
  videoProvider?: string;
  videoReference?: string;
}): PlaybackSource {
  if (episode.videoProvider === "url" && episode.videoReference) {
    return { kind: "file", src: episode.videoReference };
  }

  return { kind: "unavailable" };
}
