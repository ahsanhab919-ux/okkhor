import type { MembershipRepository } from "../domain/membership-types";

import { getMemoryMembershipRepository } from "./membership-store";
import { getPostgresMembershipRepository } from "./postgres-membership-repository";

type MembershipStorageDriver = "auto" | "memory" | "postgres";

function getMembershipStorageDriver(): MembershipStorageDriver {
  const driver = process.env.MEMBERSHIP_STORAGE_DRIVER;

  if (driver === "memory" || driver === "postgres") {
    return driver;
  }

  return "auto";
}

export function getMembershipRepository(): MembershipRepository {
  const driver = getMembershipStorageDriver();

  if (driver === "memory") {
    return getMemoryMembershipRepository();
  }

  if (driver === "postgres") {
    return getPostgresMembershipRepository();
  }

  if (process.env.NODE_ENV === "test" || process.env.NEXT_PHASE === "phase-production-build") {
    return getMemoryMembershipRepository();
  }

  if (process.env.DATABASE_URL) {
    return getPostgresMembershipRepository();
  }

  throw new Error(
    "Membership storage misconfiguration: DATABASE_URL is required outside test environments. Set DATABASE_URL, or set MEMBERSHIP_STORAGE_DRIVER=memory for local, non-durable work.",
  );
}
