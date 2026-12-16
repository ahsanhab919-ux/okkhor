import { randomUUID } from "node:crypto";

import { hash } from "bcryptjs";

import type { AuthRepository, UserRecord } from "@/src/modules/identity/domain/auth-types";
import {
  isValidBangladeshPhone,
  normalizeBangladeshPhone,
} from "@/src/modules/identity/domain/phone-auth";
import { getAuthRepository } from "@/src/modules/identity/infrastructure/auth-repository";
import {
  getStaffScopeRepository,
  type StaffScopeRepository,
} from "@/src/modules/identity/infrastructure/staff-scope-repository";

/** The bcrypt cost the bootstrap hashes at; vitest pays 4 so the suite stays fast (`auth-service` L104). */
const PASSWORD_SALT_ROUNDS = process.env.NODE_ENV === "test" ? 4 : 12;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PASSWORD_POLICY = /^(?=.*[A-Za-z])(?=.*\d).{8,128}$/;
const DEFAULT_OWNER_DISPLAY_NAME = "Okkhor Owner";
const DEFAULT_OWNER_LOCALE = "bn-BD";

/**
 * The bootstrap inputs, read verbatim from the environment by `scripts/bootstrap-admin.ts`
 * (`BOOTSTRAP_ADMIN_EMAIL` / `_PASSWORD` / `_NAME` / `_PHONE`). `phoneNumber` arrives raw: the
 * planner normalizes and validates it, so the script carries no validation of its own.
 */
export type OwnerBootstrapInput = {
  email: string;
  password: string;
  displayName: string;
  phoneNumber?: string;
};

/**
 * The three outcomes of spec §7 step 4. `create` carries the normalized values the writer needs;
 * `promote` and `noop` carry the account the planner already read, so the writer never re-queries it.
 */
export type OwnerBootstrapPlan =
  | { action: "create"; email: string; displayName: string; phoneNumber?: string }
  | { action: "promote"; user: UserRecord }
  | { action: "noop"; user: UserRecord };

/** What `applyOwnerBootstrap` reports, which is the script's log line. */
export type OwnerBootstrapOutcome = {
  action: "created" | "promoted" | "unchanged";
  userId: string;
};

/**
 * The seams the script and the unit suite inject (the `runContentTrashPurge(deps = {})` shape). Under
 * vitest the defaults already select the memory drivers; the suite injects them anyway so the time
 * stamp and the hasher are deterministic and free.
 */
export type OwnerBootstrapDeps = {
  users?: Pick<AuthRepository, "getUserByEmail" | "createUser" | "updateUser">;
  scopes?: Pick<StaffScopeRepository, "replaceScopes">;
  now?: () => string;
  hashPassword?: (password: string) => Promise<string>;
};

/** Whether a row already *is* the owner — the state Task 1's migration leaves a `super_admin` in. */
function isOwnerRecord(user: UserRecord): boolean {
  return user.accountKind === "staff" && user.staffTier === "owner";
}

/**
 * Decides what the bootstrap must do, and validates the inputs it needs in order to do it (§7
 * step 4).
 *
 * The password policy is enforced **only** on the create path: a converged account keeps its existing
 * password hash, so demanding the environment password would force an operator to re-supply a secret
 * this script is explicitly forbidden to overwrite (D6).
 */
export function resolveOwnerBootstrapPlan(
  input: OwnerBootstrapInput,
  existing: UserRecord | undefined,
): OwnerBootstrapPlan {
  const email = input.email.trim().toLowerCase();

  if (email === "" || !EMAIL_PATTERN.test(email)) {
    throw new Error("BOOTSTRAP_ADMIN_EMAIL is required (e.g. owner@example.com).");
  }

  const rawPhone = input.phoneNumber?.trim() ?? "";
  const phoneNumber = rawPhone === "" ? undefined : normalizeBangladeshPhone(rawPhone);

  if (phoneNumber !== undefined && !isValidBangladeshPhone(phoneNumber)) {
    throw new Error("BOOTSTRAP_ADMIN_PHONE must be a valid Bangladesh mobile number when set.");
  }

  const displayName = (input.displayName.trim() || DEFAULT_OWNER_DISPLAY_NAME).slice(0, 80);

  if (existing) {
    return isOwnerRecord(existing)
      ? { action: "noop", user: existing }
      : { action: "promote", user: existing };
  }

  if (!PASSWORD_POLICY.test(input.password)) {
    throw new Error(
      "BOOTSTRAP_ADMIN_PASSWORD must be 8–128 characters and include at least one letter and one number.",
    );
  }

  return { action: "create", email, displayName, ...(phoneNumber ? { phoneNumber } : {}) };
}

/**
 * Asserts the owner: creates the account on a fresh deployment, converges an existing account onto
 * the owner in place, and reports `unchanged` when it already is one. The convergence writes exactly
 * three columns — `account_kind`, `staff_tier` and `roles` (cleared, D6) — so the password hash, the
 * TOTP credential, the recovery codes and the audit history all survive untouched.
 *
 * No scope row is written: the owner's scope set is `ownerScopeSet()`, derived at mint (Task 8's
 * `scopesForStaff`). The one scope write is the **clear**, so a grant the account carried as an admin
 * cannot outlive its promotion.
 */
export async function applyOwnerBootstrap(
  input: OwnerBootstrapInput,
  deps: OwnerBootstrapDeps = {},
): Promise<OwnerBootstrapOutcome> {
  const users = deps.users ?? getAuthRepository();
  const scopes = deps.scopes ?? getStaffScopeRepository();
  const now = deps.now ?? (() => new Date().toISOString());
  const hashPassword =
    deps.hashPassword ?? ((password: string) => hash(password, PASSWORD_SALT_ROUNDS));

  const plan = resolveOwnerBootstrapPlan(input, await users.getUserByEmail(input.email));

  if (plan.action === "noop") {
    return { action: "unchanged", userId: plan.user.id };
  }

  if (plan.action === "promote") {
    await users.updateUser({
      ...plan.user,
      accountKind: "staff",
      staffTier: "owner",
      roles: [],
      updatedAt: now(),
    });
    // The clear writes no row, so `grantedBy` is unused on this path; passing the account's own id
    // keeps the argument a real `uuid` for the `auth_staff_scope_grants.granted_by` foreign key.
    await scopes.replaceScopes(plan.user.id, [], plan.user.id);

    return { action: "promoted", userId: plan.user.id };
  }

  const timestamp = now();
  const record: UserRecord = {
    id: randomUUID(),
    email: plan.email,
    ...(plan.phoneNumber ? { phoneNumber: plan.phoneNumber } : {}),
    displayName: plan.displayName,
    locale: DEFAULT_OWNER_LOCALE,
    roles: [],
    accountKind: "staff",
    staffTier: "owner",
    createdAt: timestamp,
    updatedAt: timestamp,
    passwordUpdatedAt: timestamp,
    passwordHash: await hashPassword(input.password),
    emailVerifiedAt: timestamp,
  };

  await users.createUser(record);

  return { action: "created", userId: record.id };
}
