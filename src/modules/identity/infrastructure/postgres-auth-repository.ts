import type { Pool } from "pg";

import type {
  AuthDeviceRecord,
  AuthRepository,
  AuthSessionRecord,
  SessionRevokeReason,
  UserRole,
  UserRecord,
  VerificationCodeRecord,
} from "@/src/modules/identity/domain/auth-types";
import type { VerificationCodePurpose } from "@/src/modules/identity/domain/auth-codes";
import { getSharedPostgresPool } from "@/src/modules/platform/infrastructure/postgres-config";

type PostgresUserRow = {
  id: string;
  email: string;
  phone_number: string | null;
  display_name: string;
  bio: string | null;
  locale: string;
  roles: UserRole[];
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

function getPool() {
  return getSharedPostgresPool();
}

function createPostgresAuthRepository(pool: Pool): AuthRepository {
  return {
    async getUserById(id) {
      const result = await pool.query<PostgresUserRow>("SELECT * FROM auth_users WHERE id = $1 LIMIT 1", [id]);

      return result.rows[0] ? mapUserRow(result.rows[0]) : undefined;
    },
    async getUserByEmail(email) {
      const result = await pool.query<PostgresUserRow>("SELECT * FROM auth_users WHERE email = $1 LIMIT 1", [email]);

      return result.rows[0] ? mapUserRow(result.rows[0]) : undefined;
    },
    async getUserByPhone(phoneNumber) {
      const result = await pool.query<PostgresUserRow>("SELECT * FROM auth_users WHERE phone_number = $1 LIMIT 1", [phoneNumber]);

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
    async listUsers() {
      const result = await pool.query<PostgresUserRow>(
        "SELECT * FROM auth_users ORDER BY created_at DESC LIMIT 500",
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
            created_at,
            updated_at,
            last_login_at,
            password_updated_at,
            password_hash,
            email_verified_at,
            phone_verified_at
          ) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, $10, $11, $12, $13, $14)
        `,
        [
          user.id,
          user.email,
          user.phoneNumber ?? null,
          user.displayName,
          user.bio ?? null,
          user.locale,
          JSON.stringify(user.roles),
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
    async updateUser(user) {
      await pool.query(
        `
          UPDATE auth_users
          SET email = $2,
              phone_number = $3,
              display_name = $4,
              bio = $5,
              locale = $6,
              roles = $7::jsonb,
              created_at = $8,
              updated_at = $9,
              last_login_at = $10,
              password_updated_at = $11,
              password_hash = $12,
              email_verified_at = $13,
              phone_verified_at = $14
          WHERE id = $1
        `,
        [
          user.id,
          user.email,
          user.phoneNumber ?? null,
          user.displayName,
          user.bio ?? null,
          user.locale,
          JSON.stringify(user.roles),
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
    async getSessionById(id) {
      const result = await pool.query<PostgresSessionRow>("SELECT * FROM auth_sessions WHERE id = $1 LIMIT 1", [id]);

      return result.rows[0] ? mapSessionRow(result.rows[0]) : undefined;
    },
    createSession: async (record) => {
      await pool.query(
        `INSERT INTO auth_sessions (id, user_id, family_id, parent_session_id, device_id, refresh_token_hash, created_at, last_seen_at, expires_at, rotated_at, revoked_at, revoke_reason)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
        [
          record.id,
          record.userId,
          record.familyId,
          record.parentSessionId ?? null,
          record.deviceId ?? null,
          record.refreshTokenHash,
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
    createDevice: async (record) => {
      await pool.query(
        `INSERT INTO auth_devices
           (id, user_id, device_hash, created_at, last_seen_at, device_type, device_name, user_agent, first_seen_at, last_ip)
         VALUES ($1, $2, $3, $4::timestamptz, $5::timestamptz, $6, $7, $8, $9::timestamptz, $10)`,
        [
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
        ],
      );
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
    async createVerificationCode(record) {
      await pool.query(
        `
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
  };
}

export function getPostgresAuthRepository(): AuthRepository {
  if (!globalThis.__okkhorPostgresAuthRepository) {
    globalThis.__okkhorPostgresAuthRepository = createPostgresAuthRepository(getPool());
  }

  return globalThis.__okkhorPostgresAuthRepository;
}
