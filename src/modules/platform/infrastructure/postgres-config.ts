import { Pool, type PoolClient, type PoolConfig } from "pg";

declare global {
  var __okkhorSharedPostgresPool: Pool | undefined;
}

function readPositiveInteger(value: string | undefined, fallback: number) {
  if (!value) {
    return fallback;
  }

  const parsed = Number.parseInt(value, 10);

  if (!Number.isFinite(parsed) || parsed <= 0) {
    return fallback;
  }

  return parsed;
}

export function getPostgresConnectionString() {
  const connectionString = process.env.DATABASE_URL;

  if (!connectionString) {
    throw new Error("DATABASE_URL is required when a module uses the postgres driver.");
  }

  return connectionString;
}

/**
 * Connection string used by node-pg-migrate and other DDL paths. Falls back to
 * DATABASE_URL so local development without role separation keeps working.
 */
export function getMigrationConnectionString() {
  const migrationUrl = process.env.MIGRATION_DATABASE_URL;

  if (migrationUrl) {
    return migrationUrl;
  }

  return getPostgresConnectionString();
}

export function getPostgresPoolConfig(): PoolConfig {
  const sslMode = process.env.DB_SSL?.trim().toLowerCase();
  const ssl =
    sslMode === "true" || sslMode === "require"
      ? { rejectUnauthorized: process.env.DB_SSL_REJECT_UNAUTHORIZED !== "false" }
      : undefined;

  return {
    connectionString: getPostgresConnectionString(),
    max: readPositiveInteger(process.env.DB_POOL_MAX, 10),
    idleTimeoutMillis: readPositiveInteger(process.env.DB_POOL_IDLE_TIMEOUT_MS, 10_000),
    connectionTimeoutMillis: readPositiveInteger(process.env.DB_POOL_CONNECTION_TIMEOUT_MS, 5_000),
    maxUses: readPositiveInteger(process.env.DB_POOL_MAX_USES, 7_500),
    statement_timeout: readPositiveInteger(process.env.DB_STATEMENT_TIMEOUT_MS, 15_000),
    idle_in_transaction_session_timeout: readPositiveInteger(
      process.env.DB_IDLE_IN_TRANSACTION_TIMEOUT_MS,
      15_000
    ),
    allowExitOnIdle: process.env.NODE_ENV !== "production",
    ...(ssl ? { ssl } : {}),
  };
}

/**
 * Shared PostgreSQL pool singleton for all modular-monolith repositories. Prevents the 16x
 * connection multiplication across domain modules and attaches an error handler so an idle backend
 * drop cannot crash the Node.js process with an unhandled EventEmitter error.
 */
export function getSharedPostgresPool(): Pool {
  if (!globalThis.__okkhorSharedPostgresPool) {
    const pool = new Pool(getPostgresPoolConfig());
    pool.on("error", (error) => {
      console.error("[postgres] Unexpected error on idle pool client.", error);
    });
    globalThis.__okkhorSharedPostgresPool = pool;
  }

  return globalThis.__okkhorSharedPostgresPool;
}

export async function closeSharedPostgresPool(): Promise<void> {
  const pool = globalThis.__okkhorSharedPostgresPool;
  globalThis.__okkhorSharedPostgresPool = undefined;

  if (pool) {
    await pool.end();
  }
}

/**
 * Runs `fn` inside a single Postgres transaction on a checked-out client: commits on success,
 * rolls back on any throw, and always releases the client. Mirrors the table-as-queue pattern the
 * media-transcode repository uses (`FOR UPDATE SKIP LOCKED`).
 */
export async function withTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await getSharedPostgresPool().connect();

  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
