export type SettingsErrorCode = "SETTINGS_VALIDATION_FAILED";

export class SettingsError extends Error {
  constructor(
    message: string,
    public readonly code: SettingsErrorCode,
    public readonly status: number,
  ) {
    super(message);
    this.name = "SettingsError";
  }
}
