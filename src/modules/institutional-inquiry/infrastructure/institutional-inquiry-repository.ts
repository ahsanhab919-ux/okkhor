import { resolveInstitutionalInquiryRepositoryDriver } from "@/src/modules/institutional-inquiry/domain/institutional-inquiry-config";
import type { InstitutionalInquiryRepository } from "@/src/modules/institutional-inquiry/domain/institutional-inquiry-types";
import { getMemoryInstitutionalInquiryRepository } from "@/src/modules/institutional-inquiry/infrastructure/institutional-inquiry-store";
import { getPostgresInstitutionalInquiryRepository } from "@/src/modules/institutional-inquiry/infrastructure/postgres-institutional-inquiry-repository";

export function getInstitutionalInquiryRepository(): InstitutionalInquiryRepository {
  const driver = resolveInstitutionalInquiryRepositoryDriver();

  if (driver === "memory") {
    return getMemoryInstitutionalInquiryRepository();
  }

  if (driver === "postgres") {
    return getPostgresInstitutionalInquiryRepository();
  }

  if (process.env.NODE_ENV === "test" || process.env.NEXT_PHASE === "phase-production-build") {
    return getMemoryInstitutionalInquiryRepository();
  }

  if (process.env.DATABASE_URL) {
    return getPostgresInstitutionalInquiryRepository();
  }

  throw new Error(
    "Institutional inquiry storage misconfiguration: DATABASE_URL is required outside test environments. Set DATABASE_URL, or set INSTITUTIONAL_INQUIRY_STORAGE_DRIVER=memory for local, non-durable work.",
  );
}
