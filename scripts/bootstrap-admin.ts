import { randomUUID } from "node:crypto";

import { hash } from "bcryptjs";

import { isValidBangladeshPhone, normalizeBangladeshPhone } from "../src/modules/identity/domain/phone-auth";
import type { UserRole } from "../src/modules/identity/domain/auth-types";
import { getPostgresAuthRepository } from "../src/modules/identity/infrastructure/postgres-auth-repository";
import { closeSharedPostgresPool } from "../src/modules/platform/infrastructure/postgres-config";

const PASSWORD_POLICY = /^(?=.*[A-Za-z])(?=.*\d).{8,128}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Idempotent initial administrator bootstrap script for fresh PostgreSQL deployments.
 *
 * Reads `BOOTSTRAP_ADMIN_EMAIL`, `BOOTSTRAP_ADMIN_PASSWORD`, optional `BOOTSTRAP_ADMIN_PHONE`, and
 * optional `BOOTSTRAP_ADMIN_NAME` from the environment. The email is the account identifier (2b), so
 * it is required while the phone number is optional. If the account does not exist yet, creates it —
 * email verified so the account can use the platform immediately — with `["learner", "scholar",
 * "admin", "super_admin"]` roles; if it already exists, ensures `"admin"`, `"scholar"`, and
 * `"super_admin"` are present without overwriting the existing password hash.
 */
async function main() {
  const email = process.env.BOOTSTRAP_ADMIN_EMAIL?.trim() ?? "";
  const rawPhone = process.env.BOOTSTRAP_ADMIN_PHONE?.trim() ?? "";
  const password = process.env.BOOTSTRAP_ADMIN_PASSWORD ?? "";
  const displayName = (process.env.BOOTSTRAP_ADMIN_NAME?.trim() || "Okkhor Administrator").slice(0, 80);

  if (!email || !EMAIL_PATTERN.test(email)) {
    throw new Error("BOOTSTRAP_ADMIN_EMAIL is required (e.g. admin@example.com).");
  }

  const phoneNumber = rawPhone === "" ? undefined : normalizeBangladeshPhone(rawPhone);
  if (phoneNumber !== undefined && !isValidBangladeshPhone(phoneNumber)) {
    throw new Error("BOOTSTRAP_ADMIN_PHONE must be a valid Bangladesh mobile number when set.");
  }

  const repository = getPostgresAuthRepository();
  const existing = await repository.getUserByEmail(email);

  if (existing) {
    const requiredRoles: UserRole[] = ["learner", "scholar", "admin", "super_admin"];
    const mergedRoles = Array.from(new Set<UserRole>([...existing.roles, ...requiredRoles]));

    if (mergedRoles.length !== existing.roles.length) {
      await repository.updateUser({
        ...existing,
        roles: mergedRoles,
        updatedAt: new Date().toISOString(),
      });
      console.log(`Promoted existing account (${existing.id}) to roles: ${mergedRoles.join(", ")}.`);
    } else {
      console.log(`Bootstrap admin account (${existing.id}) already configured; no changes needed.`);
    }

    return;
  }

  if (!PASSWORD_POLICY.test(password)) {
    throw new Error(
      "BOOTSTRAP_ADMIN_PASSWORD must be 8–128 characters and include at least one letter and one number.",
    );
  }

  const now = new Date().toISOString();
  const id = randomUUID();
  const passwordHash = await hash(password, 12);

  await repository.createUser({
    id,
    email,
    phoneNumber,
    displayName,
    locale: "bn-BD",
    roles: ["learner", "scholar", "admin", "super_admin"],
    // The bootstrap account is the owner under the staff model (spec §3.2); Task 16 converges this
    // script onto it.
    accountKind: "staff",
    staffTier: "owner",
    createdAt: now,
    updatedAt: now,
    passwordUpdatedAt: now,
    passwordHash,
    emailVerifiedAt: now,
  });

  console.log(`Created bootstrap admin account (${id}) for ${displayName}.`);
}

main()
  .catch((error: unknown) => {
    console.error("Failed to bootstrap admin account.");
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeSharedPostgresPool();
  });
