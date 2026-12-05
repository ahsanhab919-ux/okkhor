export type InstitutionalInquiryErrorCode = "INSTITUTIONAL_INQUIRY_VALIDATION_FAILED";

export class InstitutionalInquiryError extends Error {
  constructor(
    message: string,
    public readonly code: InstitutionalInquiryErrorCode,
    public readonly status: number,
  ) {
    super(message);
    this.name = "InstitutionalInquiryError";
  }
}
