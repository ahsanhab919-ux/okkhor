export type InstitutionalInquiryStorageDriver = "auto" | "memory" | "postgres";

/**
 * The institutional-inquiry storage selection (`auto | memory | postgres`), read once in
 * `infrastructure`.
 */
export function resolveInstitutionalInquiryRepositoryDriver(): InstitutionalInquiryStorageDriver {
  const driver = process.env.INSTITUTIONAL_INQUIRY_STORAGE_DRIVER;

  if (driver === "memory" || driver === "postgres") {
    return driver;
  }

  return "auto";
}
