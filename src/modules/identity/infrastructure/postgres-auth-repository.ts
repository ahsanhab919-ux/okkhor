import type { Pool } from "pg";

import type {
  AdminAuditEvent,
  AdminAuditRecord,
  AuthDeviceRecord,
  AuthRepository,
  AuthSessionRecord,
  PasswordResetCommit,
  RecoveryCodeRecord,
  SessionRevokeReason,
  TotpCredentialRecord,
  UserRole,
  UserRecord,
  VerificationCodeRecord,
} from "@/src/modules/identity/domain/auth-types";
import type { VerificationCodePurpose } from "@/src/modules/identity/domain/auth-codes";
import { appendOutboxEvent, withTransaction } from "@/src/modules/platform/infrastructure/outbox";
import { getSharedPostgresPool } from "@/src/modules/platform/infrastructure/postgres-config";

type PostgresUserRow = {
  id: string;
  email: string;
  phone_number: string | null;
  display_name: string;
  bio: string | null;
  locale: string;
  roles: UserRole[];
  account_kind: string | null;
  staff_tier: string | null;
  must_change_password: boolean | null;
  deactivated_at: Date | string | null;
  created_at: Date | string;
  updated_at: Date | string;
  last_login_at: Date | string | null;
  password_updated_at: Date | string;
  password_hash: string;
  email_verified_at: Date | string | null;
  phone_verified_at: Date | string | null;
};

type PostgresSessionRow = {
  id: string;
  user_id: string;
  family_id: string;
  parent_session_id: string | null;
  device_id: string | null;
  refresh_token_hash: string;
  audience: string | null;
  created_at: Date | string;
  last_seen_at: Date | string;
  expires_at: Date | string;
  rotated_at: Date | string | null;
  revoked_at: Date | string | null;
  revoke_reason: string | null;
};

type PostgresDeviceRow = {
  id: string;
  user_id: string;
  device_hash: string;
  created_at: Date | string;
  last_seen_at: Date | string;
  device_type: string | null;
  device_name: string | null;
  user_agent: string | null;
  first_seen_at: Date | string | null;
  last_ip: string | null;
};

type PostgresVerificationCodeRow = {
  id: string;
  user_id: string;
  purpose: VerificationCodePurpose;
  destination: string;
  code_hash: string;
  created_at: Date | string;
  expires_at: Date | string;
  used_at: Date | string | null;
};

type PostgresTotpCredentialRow = {
  user_id: string;
  secret_ciphertext: string;
  confirmed_at: Date | string | null;
  /** `bigint`, which the `pg` driver returns as a string. */
  last_used_step: string | null;
  created_at: Date | string;
  updated_at: Date | string;
};

type PostgresRecoveryCodeRow = {
  id: string;
  user_id: string;
  code_hash: string;
  used_at: Date | string | null;
  created_at: Date | string;
};

type PostgresAdminAuditRow = {
  id: string;
  user_id: string | null;
  event: AdminAuditEvent;
  ip: string | null;
  user_agent: string | null;
  metadata: Record<string, unknown> | null;
  created_at: Date | string;
};

declare global {
  var __okkhorPostgresAuthRepository: AuthRepository | undefined;
}

/** Renders a `timestamptz` (a `Date` from `pg`) or a stored string as an ISO-8601 instant. */
function toIso(value: Date | string | null): string | undefined {
  if (value === null || value === undefined) {
    return undefined;
  }

  return value instanceof Date ? value.toISOString() : value;
}

function toIsoRequired(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : value;
}

function mapUserRow(row: PostgresUserRow): UserRecord {
  return {
    id: row.id,
    email: row.email,
    phoneNumber: row.phone_number || undefined,
    displayName: row.display_name,
    bio: row.bio ?? undefined,
    locale: row.locale,
    roles: row.roles,
    accountKind: row.account_kind === "staff" ? "staff" : "member",
    staffTier: row.staff_tier === "owner" ? "owner" : row.staff_tier === "admin" ? "admin" : undefined,
    mustChangePassword: row.must_change_password ?? undefined,
    deactivatedAt: toIso(row.deactivated_at),
    createdAt: toIsoRequired(row.created_at),
    updatedAt: toIsoRequired(row.updated_at),
    lastLoginAt: toIso(row.last_login_at),
    passwordUpdatedAt: toIsoRequired(row.password_updated_at),
    passwordHash: row.password_hash,
    emailVerifiedAt: toIso(row.email_verified_at),
    phoneVerifiedAt: toIso(row.phone_verified_at),
  };
}

function mapSessionRow(row: PostgresSessionRow): AuthSessionRecord {
  return {
    id: row.id,
    userId: row.user_id,
    familyId: row.family_id,
    audience: row.audience === "staff" ? "staff" : "member",
    parentSessionId: row.parent_session_id ?? undefined,
    deviceId: row.device_id ?? undefined,
    refreshTokenHash: row.refresh_token_hash,
    createdAt: toIsoRequired(row.created_at),
    lastSeenAt: toIsoRequired(row.last_seen_at),
    expiresAt: toIsoRequired(row.expires_at),
    rotatedAt: toIso(row.rotated_at),
    revokedAt: toIso(row.revoked_at),
    revokeReason: (row.revoke_reason ?? undefined) as SessionRevokeReason | undefined,
  };
}

function mapDeviceRow(row: PostgresDeviceRow): AuthDeviceRecord {
  return {
    id: row.id,
    userId: row.user_id,
    deviceHash: row.device_hash,
    createdAt: toIsoRequired(row.created_at),
    lastSeenAt: toIsoRequired(row.last_seen_at),
    deviceType: (row.device_type ?? undefined) as AuthDeviceRecord["deviceType"],
    deviceName: row.device_name ?? undefined,
    userAgent: row.user_agent ?? undefined,
    firstSeenAt: toIso(row.first_seen_at),
    lastIp: row.last_ip ?? undefined,
  };
}

function mapVerificationCodeRow(row: PostgresVerificationCodeRow): VerificationCodeRecord {
  return {
    id: row.id,
    userId: row.user_id,
    purpose: row.purpose,
    destination: row.destination,
    codeHash: row.code_hash,
    createdAt: toIsoRequired(row.created_at),
    expiresAt: toIsoRequired(row.expires_at),
    usedAt: toIso(row.used_at),
  };
}

function mapTotpCredentialRow(row: PostgresTotpCredentialRow): TotpCredentialRecord {
  return {
    userId: row.user_id,
    secretCiphertext: row.secret_ciphertext,
    confirmedAt: toIso(row.confirmed_at),
    lastUsedStep: row.last_used_step === null ? undefined : Number(row.last_used_step),
    createdAt: toIsoRequired(row.created_at),
    updatedAt: toIsoRequired(row.updated_at),
  };
}

function mapRecoveryCodeRow(row: PostgresRecoveryCodeRow): RecoveryCodeRecord {
  return {
    id: row.id,
    userId: row.user_id,
    codeHash: row.code_hash,
    usedAt: toIso(row.used_at),
    createdAt: toIsoRequired(row.created_at),
  };
}

function mapAdminAuditRow(row: PostgresAdminAuditRow): AdminAuditRecord {
  return {
    id: row.id,
    userId: row.user_id ?? undefined,
    event: row.event,
    ip: row.ip ?? undefined,
    userAgent: row.user_agent ?? undefined,
    metadata: row.metadata ?? {},
    createdAt: toIsoRequired(row.created_at),
  };
}

function getPool() {
  return getSharedPostgresPool();
}

function createPostgresAuthRepository(pool: Pool): AuthRepository {
  return {
    async getUserById(id) {
      const result = await pool.query<PostgresUserRow>("SELECT * FROM auth_users WHERE id = $1 LIMIT 1", [id]);

      return result.rows[0] ? mapUserRow(result.rows[0]) : undefined;
    },
    async getUserByEmail(email, accountKind) {
      // Case-insensitive lookup: emails are stored lowercased, but `lower(email)` also matches any
      // legacy row written before normalization, so a case variation still resolves to one account.
      const result = accountKind
        ? await pool.query<PostgresUserRow>(
            "SELECT * FROM auth_users WHERE lower(email) = $1 AND account_kind = $2 LIMIT 1",
            [email.toLowerCase(), accountKind],
          )
        : await pool.query<PostgresUserRow>(
            "SELECT * FROM auth_users WHERE lower(email) = $1 LIMIT 1",
            [email.toLowerCase()],
          );

      return result.rows[0] ? mapUserRow(result.rows[0]) : undefined;
    },
    async getUserByPhone(phoneNumber, accountKind) {
      const result = accountKind
        ? await pool.query<PostgresUserRow>(
            "SELECT * FROM auth_users WHERE phone_number = $1 AND account_kind = $2 LIMIT 1",
            [phoneNumber, accountKind],
          )
        : await pool.query<PostgresUserRow>(
            "SELECT * FROM auth_users WHERE phone_number = $1 LIMIT 1",
            [phoneNumber],
          );

      return result.rows[0] ? mapUserRow(result.rows[0]) : undefined;
    },
    async listProfilesByIds(ids) {
      if (ids.length === 0) {
        return [];
      }

      const result = await pool.query<{ id: string; display_name: string }>(
        "SELECT id, display_name FROM auth_users WHERE id = ANY($1)",
        [ids],
      );

      return result.rows.map((row) => ({ id: row.id, displayName: row.display_name }));
    },
    async listUsersPage({ limit, offset }) {
      // `id` is a tiebreaker so a page boundary cannot repeat or skip a row when `created_at` ties.
      const result = await pool.query<PostgresUserRow>(
        "SELECT * FROM auth_users ORDER BY created_at DESC, id DESC LIMIT $1 OFFSET $2",
        [limit, offset],
      );

      return result.rows.map(mapUserRow);
    },
    async listUsersByRole(role, options) {
      const limit = Math.min(Math.max(options?.limit ?? 100, 1), 200);
      const result = await pool.query<PostgresUserRow>(
        "SELECT * FROM auth_users WHERE roles @> $1::jsonb ORDER BY created_at DESC LIMIT $2",
        [JSON.stringify([role]), limit],
      );

      return result.rows.map(mapUserRow);
    },
    async countUsersByRole(role) {
      const result = await pool.query<{ count: string }>(
        "SELECT COUNT(*)::text AS count FROM auth_users WHERE roles @> $1::jsonb",
        [JSON.stringify([role])],
      );

      return Number(result.rows[0]?.count ?? 0);
    },
    async createUser(user) {
      await pool.query(
        `
          INSERT INTO auth_users (
            id,
            email,
            phone_number,
            display_name,
            bio,
            locale,
            roles,
            account_kind,
            staff_tier,
            must_change_password,
            deactivated_at,
            created_at,
            updated_at,
            last_login_at,
            password_updated_at,
            password_hash,
            email_verified_at,
            phone_verified_at
          ) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18)
        `,
        [
          user.id,
          user.email,
          user.phoneNumber ?? null,
          user.displayName,
          user.bio ?? null,
          user.locale,
          JSON.stringify(user.roles),
          user.accountKind,
          user.staffTier ?? null,
          user.mustChangePassword ?? false,
          user.deactivatedAt ?? null,
          user.createdAt,
          user.updatedAt,
          user.lastLoginAt ?? null,
          user.passwordUpdatedAt,
          user.passwordHash,
          user.emailVerifiedAt ?? null,
          user.phoneVerifiedAt ?? null,
        ],
      );
    },
    async updateUser(user, event) {
      const sql = `
          UPDATE auth_users
          SET email = $2,
              phone_number = $3,
              display_name = $4,
              bio = $5,
              locale = $6,
              roles = $7::jsonb,
              account_kind = $8,
              staff_tier = $9,
              must_change_password = $10,
              deactivated_at = $11,
              created_at = $12,
              updated_at = $13,
              last_login_at = $14,
              password_updated_at = $15,
              password_hash = $16,
              email_verified_at = $17,
              phone_verified_at = $18
          WHERE id = $1
        `;
      const params = [
        user.id,
        user.email,
        user.phoneNumber ?? null,
        user.displayName,
        user.bio ?? null,
        user.locale,
        JSON.stringify(user.roles),
        user.accountKind,
        user.staffTier ?? null,
        user.mustChangePassword ?? false,
        user.deactivatedAt ?? null,
        user.createdAt,
        user.updatedAt,
        user.lastLoginAt ?? null,
        user.passwordUpdatedAt,
        user.passwordHash,
        user.emailVerifiedAt ?? null,
        user.phoneVerifiedAt ?? null,
      ];

      // A security producer passes an event so the password write and its notice commit together;
      // every other caller omits it and keeps the plain single write (`transactional-outbox-design.md` §5).
      if (event) {
        await withTransaction(async (client) => {
          await client.query(sql, params);
          await appendOutboxEvent(client, event);
        });

        return;
      }

      await pool.query(sql, params);
    },
    async getSessionById(id) {
      const result = await pool.query<PostgresSessionRow>("SELECT * FROM auth_sessions WHERE id = $1 LIMIT 1", [id]);

      return result.rows[0] ? mapSessionRow(result.rows[0]) : undefined;
    },
    createSession: async (record) => {
      await pool.query(
        `INSERT INTO auth_sessions (id, user_id, family_id, parent_session_id, device_id, refresh_token_hash, audience, created_at, last_seen_at, expires_at, rotated_at, revoked_at, revoke_reason)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
        [
          record.id,
          record.userId,
          record.familyId,
          record.parentSessionId ?? null,
          record.deviceId ?? null,
          record.refreshTokenHash,
          record.audience,
          record.createdAt,
          record.lastSeenAt,
          record.expiresAt,
          record.rotatedAt ?? null,
          record.revokedAt ?? null,
          record.revokeReason ?? null,
        ],
      );
    },
    updateSession: async (record) => {
      await pool.query(
        `UPDATE auth_sessions
         SET refresh_token_hash = $2, last_seen_at = $3, expires_at = $4, rotated_at = $5, revoked_at = $6, revoke_reason = $7
         WHERE id = $1`,
        [
          record.id,
          record.refreshTokenHash,
          record.lastSeenAt,
          record.expiresAt,
          record.rotatedAt ?? null,
          record.revokedAt ?? null,
          record.revokeReason ?? null,
        ],
      );
    },
    rotateSession: async (record) => {
      const result = await pool.query(
        `UPDATE auth_sessions
         SET rotated_at = $2, last_seen_at = $3
         WHERE id = $1 AND rotated_at IS NULL AND revoked_at IS NULL`,
        [record.id, record.rotatedAt ?? null, record.lastSeenAt],
      );

      return (result.rowCount ?? 0) > 0;
    },
    revokeSessionsByFamilyId: async (familyId, reason) => {
      await pool.query(
        `UPDATE auth_sessions
         SET revoked_at = now(), revoke_reason = $2
         WHERE family_id = $1 AND revoked_at IS NULL`,
        [familyId, reason],
      );
    },
    revokeAllSessionsByUserId: async (userId, revokedAt, reason) => {
      await pool.query(
        `UPDATE auth_sessions
         SET revoked_at = $2, revoke_reason = $3
         WHERE user_id = $1 AND revoked_at IS NULL`,
        [userId, revokedAt, reason],
      );
    },
    touchUserLastLogin: async (userId, timestamp) => {
      const result = await pool.query(
        `UPDATE auth_users
         SET last_login_at = $2, updated_at = $2
         WHERE id = $1 AND deactivated_at IS NULL`,
        [userId, timestamp],
      );

      return (result.rowCount ?? 0) > 0;
    },
    getDeviceByUserAndHash: async (userId, deviceHash) => {
      const result = await pool.query<PostgresDeviceRow>(
        "SELECT * FROM auth_devices WHERE user_id = $1 AND device_hash = $2",
        [userId, deviceHash],
      );
      const row = result.rows[0];
      return row ? mapDeviceRow(row) : undefined;
    },
    getDeviceById: async (id) => {
      const result = await pool.query<PostgresDeviceRow>(
        "SELECT * FROM auth_devices WHERE id = $1",
        [id],
      );
      const row = result.rows[0];
      return row ? mapDeviceRow(row) : undefined;
    },
    createDevice: async (record, event) => {
      const sql = `INSERT INTO auth_devices
           (id, user_id, device_hash, created_at, last_seen_at, device_type, device_name, user_agent, first_seen_at, last_ip)
         VALUES ($1, $2, $3, $4::timestamptz, $5::timestamptz, $6, $7, $8, $9::timestamptz, $10)`;
      const params = [
        record.id,
        record.userId,
        record.deviceHash,
        record.createdAt,
        record.lastSeenAt,
        record.deviceType ?? "other",
        record.deviceName ?? null,
        record.userAgent ?? null,
        record.firstSeenAt ?? record.createdAt,
        record.lastIp ?? null,
      ];

      // The `security.new_device` producer passes an event so the new device and its notice commit
      // together (`transactional-outbox-design.md` §5, §8).
      if (event) {
        await withTransaction(async (client) => {
          await client.query(sql, params);
          await appendOutboxEvent(client, event);
        });

        return;
      }

      await pool.query(sql, params);
    },
    createDeviceWithinLimit: async (record, limit, event) => {
      const sql = `INSERT INTO auth_devices
           (id, user_id, device_hash, created_at, last_seen_at, device_type, device_name, user_agent, first_seen_at, last_ip)
         VALUES ($1, $2, $3, $4::timestamptz, $5::timestamptz, $6, $7, $8, $9::timestamptz, $10)`;
      const params = [
        record.id,
        record.userId,
        record.deviceHash,
        record.createdAt,
        record.lastSeenAt,
        record.deviceType ?? "other",
        record.deviceName ?? null,
        record.userAgent ?? null,
        record.firstSeenAt ?? record.createdAt,
        record.lastIp ?? null,
      ];

      // The cap check and the insert run in one transaction behind a per-user advisory lock, so two
      // concurrent new-device sign-ins for one account are serialized: the second sees the first's
      // row and is refused rather than both racing past the check (the device-limit race).
      return withTransaction(async (client) => {
        await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`auth_device:${record.userId}`]);

        if (limit !== undefined) {
          const count = await client.query<{ count: string }>(
            "SELECT count(*)::text AS count FROM auth_devices WHERE user_id = $1",
            [record.userId],
          );

          if (Number(count.rows[0]?.count ?? 0) >= limit) {
            return false;
          }
        }

        await client.query(sql, params);

        if (event) {
          await appendOutboxEvent(client, event);
        }

        return true;
      });
    },
    listDevicesByUserId: async (userId) => {
      const result = await pool.query<PostgresDeviceRow>(
        "SELECT * FROM auth_devices WHERE user_id = $1 ORDER BY last_seen_at DESC",
        [userId],
      );
      return result.rows.map(mapDeviceRow);
    },
    setDeviceName: async (id, name) => {
      await pool.query("UPDATE auth_devices SET device_name = $2 WHERE id = $1", [id, name]);
    },
    touchDevice: async (id, lastSeenAt) => {
      await pool.query("UPDATE auth_devices SET last_seen_at = $2 WHERE id = $1", [id, lastSeenAt]);
    },
    deleteDevice: async (id) => {
      await pool.query("DELETE FROM auth_devices WHERE id = $1", [id]);
    },
    deleteDevicesByUserId: async (userId, exceptDeviceId) => {
      await pool.query(
        "DELETE FROM auth_devices WHERE user_id = $1 AND id <> COALESCE($2, '')",
        [userId, exceptDeviceId ?? null],
      );
    },
    async listSessionsByUserId(userId) {
      const result = await pool.query<PostgresSessionRow>(
        "SELECT * FROM auth_sessions WHERE user_id = $1 ORDER BY created_at ASC",
        [userId],
      );

      return result.rows.map(mapSessionRow);
    },
    async createVerificationCode(record, event) {
      const sql = `
          INSERT INTO auth_verification_codes (
            id,
            user_id,
            purpose,
            destination,
            code_hash,
            created_at,
            expires_at,
            used_at
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        `;
      const params = [
        record.id,
        record.userId,
        record.purpose,
        record.destination,
        record.codeHash,
        record.createdAt,
        record.expiresAt,
        record.usedAt ?? null,
      ];

      // The `security.reset_requested` producer passes an event so the issued reset code and its
      // notice commit together (`transactional-outbox-design.md` §5, §8).
      if (event) {
        await withTransaction(async (client) => {
          await client.query(sql, params);
          await appendOutboxEvent(client, event);
        });

        return;
      }

      await pool.query(sql, params);
    },
    async getLatestVerificationCode(userId, purpose) {
      const result = await pool.query<PostgresVerificationCodeRow>(
        "SELECT * FROM auth_verification_codes WHERE user_id = $1 AND purpose = $2 ORDER BY created_at DESC LIMIT 1",
        [userId, purpose],
      );

      return result.rows[0] ? mapVerificationCodeRow(result.rows[0]) : undefined;
    },
    async getVerificationCodeByHash(codeHash, purpose) {
      const result = await pool.query<PostgresVerificationCodeRow>(
        "SELECT * FROM auth_verification_codes WHERE code_hash = $1 AND purpose = $2 ORDER BY created_at DESC LIMIT 1",
        [codeHash, purpose],
      );

      return result.rows[0] ? mapVerificationCodeRow(result.rows[0]) : undefined;
    },
    async updateVerificationCode(record) {
      await pool.query(
        `
          UPDATE auth_verification_codes
          SET user_id = $2,
              purpose = $3,
              destination = $4,
              code_hash = $5,
              created_at = $6,
              expires_at = $7,
              used_at = $8
          WHERE id = $1
        `,
        [
          record.id,
          record.userId,
          record.purpose,
          record.destination,
          record.codeHash,
          record.createdAt,
          record.expiresAt,
          record.usedAt ?? null,
        ],
      );
    },
    async applyPasswordReset(commit) {
      // One transaction: a crash between these statements must not leave the password changed with
      // old sessions alive, nor the reset code spent with the password untouched.
      await withTransaction(async (client) => {
        await client.query(
          `UPDATE auth_users
              SET password_hash = $2,
                  password_updated_at = $3,
                  email_verified_at = COALESCE(email_verified_at, $3),
                  must_change_password = FALSE,
                  updated_at = $3
            WHERE id = $1`,
          [commit.userId, commit.passwordHash, commit.passwordUpdatedAt],
        );
        await client.query(
          "UPDATE auth_verification_codes SET used_at = $2 WHERE id = $1 AND used_at IS NULL",
          [commit.resetCodeId, commit.resetCodeUsedAt],
        );
        await client.query(
          `UPDATE auth_sessions
              SET revoked_at = $3, revoke_reason = $2
            WHERE user_id = $1 AND revoked_at IS NULL`,
          [commit.userId, commit.revokeReason, commit.resetCodeUsedAt],
        );
        await client.query("DELETE FROM auth_devices WHERE user_id = $1", [commit.userId]);
      });
    },
    async getTotpCredential(userId) {
      const result = await pool.query<PostgresTotpCredentialRow>(
        "SELECT * FROM auth_totp_credentials WHERE user_id = $1 LIMIT 1",
        [userId],
      );

      return result.rows[0] ? mapTotpCredentialRow(result.rows[0]) : undefined;
    },
    async upsertTotpCredential(record) {
      await pool.query(
        `
          INSERT INTO auth_totp_credentials (
            user_id,
            secret_ciphertext,
            confirmed_at,
            last_used_step,
            created_at,
            updated_at
          ) VALUES ($1, $2, $3, $4, $5, $6)
          ON CONFLICT (user_id) DO UPDATE SET
            secret_ciphertext = EXCLUDED.secret_ciphertext,
            confirmed_at = EXCLUDED.confirmed_at,
            last_used_step = EXCLUDED.last_used_step,
            updated_at = EXCLUDED.updated_at
        `,
        [
          record.userId,
          record.secretCiphertext,
          record.confirmedAt ?? null,
          record.lastUsedStep ?? null,
          record.createdAt,
          record.updatedAt,
        ],
      );
    },
    async initializeTotpCredential(record) {
      // `DO NOTHING` rather than `DO UPDATE`: this write only ever *creates* the pending credential, so
      // a concurrent first-time sign-in that already stored one keeps its secret and the caller is
      // told (via the returned flag) to serve the persisted one instead.
      const result = await pool.query(
        `
          INSERT INTO auth_totp_credentials (
            user_id,
            secret_ciphertext,
            confirmed_at,
            last_used_step,
            created_at,
            updated_at
          ) VALUES ($1, $2, $3, $4, $5, $6)
          ON CONFLICT (user_id) DO NOTHING
        `,
        [
          record.userId,
          record.secretCiphertext,
          record.confirmedAt ?? null,
          record.lastUsedStep ?? null,
          record.createdAt,
          record.updatedAt,
        ],
      );

      return (result.rowCount ?? 0) > 0;
    },
    async claimTotpEnrollment(userId, step, confirmedAt) {
      // `confirmed_at IS NULL` is the whole claim: only the request that flips the pending credential
      // to confirmed may write the recovery codes and mint a session, so two concurrent confirmations
      // cannot both proceed (the loser sees no row affected and is refused).
      const result = await pool.query(
        `UPDATE auth_totp_credentials
            SET confirmed_at = $3, last_used_step = $2, updated_at = $3
          WHERE user_id = $1
            AND confirmed_at IS NULL`,
        [userId, step ?? null, confirmedAt],
      );

      return (result.rowCount ?? 0) > 0;
    },
    async consumeTotpStep(userId, step, updatedAt) {
      // `last_used_step < $2` is the whole guard: the compare-and-set both rejects a replay (a step at
      // or below the highest already spent) and serializes two concurrent requests holding the same
      // code, so the loser never overwrites the winner's step.
      const result = await pool.query(
        `UPDATE auth_totp_credentials
            SET last_used_step = $2, updated_at = $3
          WHERE user_id = $1
            AND (last_used_step IS NULL OR last_used_step < $2)`,
        [userId, step, updatedAt],
      );

      return (result.rowCount ?? 0) > 0;
    },
    async getRecoveryCodesByUserId(userId) {
      const result = await pool.query<PostgresRecoveryCodeRow>(
        "SELECT * FROM auth_recovery_codes WHERE user_id = $1 ORDER BY created_at ASC",
        [userId],
      );

      return result.rows.map(mapRecoveryCodeRow);
    },
    async createRecoveryCodes(records) {
      if (records.length === 0) {
        return;
      }

      const values: unknown[] = [];
      const placeholders = records.map((record, index) => {
        const base = index * 5;
        values.push(record.id, record.userId, record.codeHash, record.usedAt ?? null, record.createdAt);

        return `($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4}, $${base + 5})`;
      });

      await pool.query(
        `INSERT INTO auth_recovery_codes (id, user_id, code_hash, used_at, created_at) VALUES ${placeholders.join(", ")}`,
        values,
      );
    },
    async consumeRecoveryCode(id, usedAt) {
      const result = await pool.query(
        "UPDATE auth_recovery_codes SET used_at = $2 WHERE id = $1 AND used_at IS NULL",
        [id, usedAt],
      );

      return (result.rowCount ?? 0) > 0;
    },
    async deleteRecoveryCodesByUserId(userId) {
      await pool.query("DELETE FROM auth_recovery_codes WHERE user_id = $1", [userId]);
    },
    async createAdminAudit(record) {
      await pool.query(
        `
          INSERT INTO auth_admin_audit (
            id,
            user_id,
            event,
            ip,
            user_agent,
            metadata,
            created_at
          ) VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7)
        `,
        [
          record.id,
          record.userId ?? null,
          record.event,
          record.ip ?? null,
          record.userAgent ?? null,
          JSON.stringify(record.metadata),
          record.createdAt,
        ],
      );
    },
    async listAdminAudit(options) {
      const limit = Math.min(Math.max(options?.limit ?? 100, 1), 500);
      const result = options?.userId
        ? await pool.query<PostgresAdminAuditRow>(
            "SELECT * FROM auth_admin_audit WHERE user_id = $1 ORDER BY created_at DESC LIMIT $2",
            [options.userId, limit],
          )
        : await pool.query<PostgresAdminAuditRow>(
            "SELECT * FROM auth_admin_audit ORDER BY created_at DESC LIMIT $1",
            [limit],
          );

      return result.rows.map(mapAdminAuditRow);
    },
  };
}

export function getPostgresAuthRepository(): AuthRepository {
  if (!globalThis.__okkhorPostgresAuthRepository) {
    globalThis.__okkhorPostgresAuthRepository = createPostgresAuthRepository(getPool());
  }

  return globalThis.__okkhorPostgresAuthRepository;
}
