export type EpisodeErrorCode =
  | "EPISODE_NOT_FOUND"
  | "EPISODE_INVALID_CURSOR"
  | "EPISODE_FORBIDDEN"
  | "EPISODE_VALIDATION_FAILED"
  | "EPISODE_CONFLICT";

export class EpisodeError extends Error {
  constructor(
    message: string,
    public readonly code: EpisodeErrorCode,
    public readonly status: number,
  ) {
    super(message);
    this.name = "EpisodeError";
  }
}
