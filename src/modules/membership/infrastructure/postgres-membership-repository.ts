import type { MembershipRepository } from "../domain/membership-types";

export function getPostgresMembershipRepository(): MembershipRepository {
  throw new Error("Postgres membership repository is not implemented yet.");
}
