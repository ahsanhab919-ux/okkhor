import { applyOwnerBootstrap } from "../src/modules/identity/application/owner-bootstrap";
import { getPostgresAuthRepository } from "../src/modules/identity/infrastructure/postgres-auth-repository";
import { createPostgresStaffScopeRepository } from "../src/modules/identity/infrastructure/staff-scope-repository";
import { closeSharedPostgresPool } from "../src/modules/platform/infrastructure/postgres-config";

/**
 * Idempotent owner bootstrap for fresh and existing PostgreSQL deployments (spec §7 step 4, D6).
 *
 * Reads `BOOTSTRAP_ADMIN_EMAIL`, `BOOTSTRAP_ADMIN_PASSWORD`, optional `BOOTSTRAP_ADMIN_PHONE`, and
 * optional `BOOTSTRAP_ADMIN_NAME`. It asserts the **owner** — a `staff` account with
 * `staffTier: "owner"` and no member role — creating one when the address is free and converging the
 * existing account when it is not. The convergence never rewrites the password hash, the TOTP
 * credential, the recovery codes or the audit history.
 */
async function main() {
  const outcome = await applyOwnerBootstrap(
    {
      email: process.env.BOOTSTRAP_ADMIN_EMAIL ?? "",
      password: process.env.BOOTSTRAP_ADMIN_PASSWORD ?? "",
      displayName: process.env.BOOTSTRAP_ADMIN_NAME ?? "",
      phoneNumber: process.env.BOOTSTRAP_ADMIN_PHONE ?? "",
    },
    {
      users: getPostgresAuthRepository(),
      scopes: createPostgresStaffScopeRepository(),
    },
  );

  if (outcome.action === "created") {
    console.log(`Created the owner account (${outcome.userId}).`);
    return;
  }

  if (outcome.action === "promoted") {
    console.log(`Converged the existing account (${outcome.userId}) onto the owner.`);
    return;
  }

  console.log(`Owner account (${outcome.userId}) already configured; no changes needed.`);
}

main()
  .catch((error: unknown) => {
    console.error("Failed to bootstrap the owner account.");
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeSharedPostgresPool();
  });
