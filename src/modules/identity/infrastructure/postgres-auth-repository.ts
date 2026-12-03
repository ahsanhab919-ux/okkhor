import type { Pool } from "pg";

import type {
  AuthRepository,
  AuthSessionRecord,
  PasswordResetRecord,
  UserRole,
  UserRecord,
} from "@/src/modules/identity/domain/auth-types";
import { getSharedPostgresPool } from "@/src/modules/platform/infrastructure/postgres-config";
import { toIso, toIsoRequired } from "@/src/modules/platform/infrastructure/timestamp-mapping";

type PostgresUserRow = {
  id: string;
  phone_number: string;
  display_name: string;
  locale: string;
  roles: UserRole[];
  created_at: Date | string;
  updated_at: Date | string;
  last_login_at: Date | string | null;
  password_updated_at: Date | string;
  password_hash: string;
  email: string | null;
};

type PostgresSessionRow = {
  id: string;
  user_id: string;
  refresh_token_hash: string;
  created_at: Date | string;
  expires_at: Date | string;
  revoked_at: Date | string | null;
};

type PostgresPasswordResetRow = {
  id: string;
  user_id: string;
  token_hash: string;
  created_at: Date | string;
  expires_at: Date | string;
  used_at: Date | string | null;
};

declare global {
  var __okkhorPostgresAuthRepository: AuthRepository | undefined;
}

function mapUserRow(row: PostgresUserRow): UserRecord {
  return {
    id: row.id,
    phoneNumber: row.phone_number,
    displayName: row.display_name,
    locale: row.locale,
    roles: row.roles,
    createdAt: toIsoRequired(row.created_at),
    updatedAt: toIsoRequired(row.updated_at),
    lastLoginAt: toIso(row.last_login_at),
    passwordUpdatedAt: toIsoRequired(row.password_updated_at),
    passwordHash: row.password_hash,
    email: row.email || undefined,
  };
}

function mapSessionRow(row: PostgresSessionRow): AuthSessionRecord {
  return {
    id: row.id,
    userId: row.user_id,
    refreshTokenHash: row.refresh_token_hash,
    createdAt: toIsoRequired(row.created_at),
    expiresAt: toIsoRequired(row.expires_at),
    revokedAt: toIso(row.revoked_at),
  };
}

function mapPasswordResetRow(row: PostgresPasswordResetRow): PasswordResetRecord {
  return {
    id: row.id,
    userId: row.user_id,
    tokenHash: row.token_hash,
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
            phone_number,
            display_name,
            locale,
            roles,
            created_at,
            updated_at,
            last_login_at,
            password_updated_at,
            password_hash,
            email
          ) VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8, $9, $10, $11)
        `,
        [
          user.id,
          user.phoneNumber,
          user.displayName,
          user.locale,
          JSON.stringify(user.roles),
          user.createdAt,
          user.updatedAt,
          user.lastLoginAt ?? null,
          user.passwordUpdatedAt,
          user.passwordHash,
          user.email ?? null,
        ],
      );
    },
    async updateUser(user) {
      await pool.query(
        `
          UPDATE auth_users
          SET phone_number = $2,
              display_name = $3,
              locale = $4,
              roles = $5::jsonb,
              created_at = $6,
              updated_at = $7,
              last_login_at = $8,
              password_updated_at = $9,
              password_hash = $10,
              email = $11
          WHERE id = $1
        `,
        [
          user.id,
          user.phoneNumber,
          user.displayName,
          user.locale,
          JSON.stringify(user.roles),
          user.createdAt,
          user.updatedAt,
          user.lastLoginAt ?? null,
          user.passwordUpdatedAt,
          user.passwordHash,
          user.email ?? null,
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
    async createPasswordReset(record) {
      await pool.query(
        `
          INSERT INTO auth_password_resets (
            id,
            user_id,
            token_hash,
            created_at,
            expires_at,
            used_at
          ) VALUES ($1, $2, $3, $4, $5, $6)
        `,
        [record.id, record.userId, record.tokenHash, record.createdAt, record.expiresAt, record.usedAt ?? null],
      );
    },
    async updatePasswordReset(record) {
      await pool.query(
        `
          UPDATE auth_password_resets
          SET user_id = $2,
              token_hash = $3,
              created_at = $4,
              expires_at = $5,
              used_at = $6
          WHERE id = $1
        `,
        [record.id, record.userId, record.tokenHash, record.createdAt, record.expiresAt, record.usedAt ?? null],
      );
    },
    async getPasswordResetByTokenHash(tokenHash) {
      const result = await pool.query<PostgresPasswordResetRow>(
        "SELECT * FROM auth_password_resets WHERE token_hash = $1 LIMIT 1",
        [tokenHash],
      );

      return result.rows[0] ? mapPasswordResetRow(result.rows[0]) : undefined;
    },
  };
}

export function getPostgresAuthRepository(): AuthRepository {
  if (!globalThis.__okkhorPostgresAuthRepository) {
    globalThis.__okkhorPostgresAuthRepository = createPostgresAuthRepository(getPool());
  }

  return globalThis.__okkhorPostgresAuthRepository;
}
