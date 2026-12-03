export type MediaErrorCode =
  | "MEDIA_BATCH_NOT_FOUND"
  | "MEDIA_ASSET_NOT_FOUND"
  | "MEDIA_FORBIDDEN"
  | "MEDIA_VALIDATION_FAILED"
  | "MEDIA_CONFLICT"
  | "MEDIA_UPLOAD_INCOMPLETE"
  | "MEDIA_OBJECT_MISSING"
  | "MEDIA_DELIVERY_UNAVAILABLE";

export class MediaError extends Error {
  constructor(
    message: string,
    public readonly code: MediaErrorCode,
    public readonly status: number,
  ) {
    super(message);
    this.name = "MediaError";
  }
}
