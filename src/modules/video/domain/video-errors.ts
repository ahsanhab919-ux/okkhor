export type VideoErrorCode =
  | "VIDEO_VALIDATION_FAILED"
  | "VIDEO_FORBIDDEN"
  | "VIDEO_NOT_FOUND";

export class VideoError extends Error {
  constructor(
    message: string,
    public readonly code: VideoErrorCode,
    public readonly status: number,
  ) {
    super(message);
    this.name = "VideoError";
  }
}
