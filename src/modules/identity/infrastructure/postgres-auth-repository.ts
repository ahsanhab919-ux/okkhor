import type { Pool } from "pg";

import type {
  AuthRepository,
  AuthSessionRecord,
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
  locale: string;
  roles: UserRole[];
  created_at: string;
  updated_at: string;
  last_login_at: string | null;
  password_updated_at: string;
  password_hash: string;
  email_verified_at: string | null;
  phone_verified_at: string | null;
};

type PostgresSessionRow = {
  id: string;
  user_id: string;
  refresh_token_hash: string;
  created_at: string;
  expires_at: string;
  revoked_at: string | null;
};

type PostgresVerificationCodeRow = {
  id: string;
  user_id: string;
  purpose: VerificationCodePurpose;
  destination: string;
  code_hash: string;
  created_at: string;
  expires_at: string;
  used_at: string | null;
};

declare global {
  var __okkhorPostgresAuthRepository: AuthRepository | undefined;
}

function mapUserRow(row: PostgresUserRow): UserRecord {
  return {
    id: row.id,
    email: row.email,
    phoneNumber: row.phone_number || undefined,
    displayName: row.display_name,
    locale: row.locale,
    roles: row.roles,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    lastLoginAt: row.last_login_at || undefined,
    passwordUpdatedAt: row.password_updated_at,
    passwordHash: row.password_hash,
    emailVerifiedAt: row.email_verified_at || undefined,
    phoneVerifiedAt: row.phone_verified_at || undefined,
  };
}

function mapSessionRow(row: PostgresSessionRow): AuthSessionRecord {
  return {
    id: row.id,
    userId: row.user_id,
    refreshTokenHash: row.refresh_token_hash,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    revokedAt: row.revoked_at || undefined,
  };
}

function mapVerificationCodeRow(row: PostgresVerificationCodeRow): VerificationCodeRecord {
  return {
    id: row.id,
    userId: row.user_id,
    purpose: row.purpose,
    destination: row.destination,
    codeHash: row.code_hash,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    usedAt: row.used_at || undefined,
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
            locale,
            roles,
            created_at,
            updated_at,
            last_login_at,
            password_updated_at,
            password_hash,
            email_verified_at,
            phone_verified_at
          ) VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8, $9, $10, $11, $12, $13)
        `,
        [
          user.id,
          user.email,
          user.phoneNumber ?? null,
          user.displayName,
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
              locale = $5,
              roles = $6::jsonb,
              created_at = $7,
              updated_at = $8,
              last_login_at = $9,
              password_updated_at = $10,
              password_hash = $11,
              email_verified_at = $12,
              phone_verified_at = $13
          WHERE id = $1
        `,
        [
          user.id,
          user.email,
          user.phoneNumber ?? null,
          user.displayName,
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
    async createSession(session) {
      await pool.query(
        `
          INSERT INTO auth_sessions (
            id,
            user_id,
            refresh_token_hash,
            created_at,
            expires_at,
            revoked_at
          ) VALUES ($1, $2, $3, $4, $5, $6)
        `,
        [session.id, session.userId, session.refreshTokenHash, session.createdAt, session.expiresAt, session.revokedAt ?? null],
      );
    },
    async updateSession(session) {
      await pool.query(
        `
          UPDATE auth_sessions
          SET user_id = $2,
              refresh_token_hash = $3,
              created_at = $4,
              expires_at = $5,
              revoked_at = $6
          WHERE id = $1
        `,
        [session.id, session.userId, session.refreshTokenHash, session.createdAt, session.expiresAt, session.revokedAt ?? null],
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
