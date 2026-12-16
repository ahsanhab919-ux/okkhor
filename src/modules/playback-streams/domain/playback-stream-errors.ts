export type PlaybackStreamErrorCode =
  | "PLAYBACK_STREAM_VALIDATION_FAILED"
  | "PLAYBACK_STREAM_NOT_FOUND"
  | "PLAYBACK_STREAM_FORBIDDEN";

export class PlaybackStreamError extends Error {
  constructor(
    message: string,
    public readonly code: PlaybackStreamErrorCode,
    public readonly status: number,
  ) {
    super(message);
    this.name = "PlaybackStreamError";
  }
}
