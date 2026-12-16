export type WatchProgressErrorCode =
  | "WATCH_PROGRESS_VALIDATION_FAILED"
  | "WATCH_PROGRESS_EPISODE_NOT_FOUND"
  | "WATCH_PROGRESS_ITEM_NOT_FOUND";

export class WatchProgressError extends Error {
  constructor(
    message: string,
    public readonly code: WatchProgressErrorCode,
    public readonly status: number,
  ) {
    super(message);
    this.name = "WatchProgressError";
  }
}
