import { Pool, type PoolConfig } from "pg";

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

const TRANSIENT_POSTGRES_CODES = new Set([
  "ECONNRESET",
  "ECONNREFUSED",
  "ETIMEDOUT",
  "EPIPE",
  "08000",
  "08003",
  "08006",
  "57P01",
  "57P02",
  "57P03",
]);

const TRANSIENT_POSTGRES_MESSAGE_RE =
  /connection terminated unexpectedly|timeout exceeded when trying to connect|client has encountered a connection error|socket hang up/i;

/**
 * True when an error reflects a transient PostgreSQL pool or socket hiccup (such as a cold-boot
 * connection burst or idle backend recycle), never a configuration, SQL, or authorization error.
 */
export function isTransientPostgresError(error: unknown): boolean {
  if (!error || typeof error !== "object") {
    return false;
  }

  const record = error as { code?: unknown; message?: unknown; cause?: unknown };

  if (typeof record.code === "string" && TRANSIENT_POSTGRES_CODES.has(record.code)) {
    return true;
  }

  if (typeof record.message === "string" && TRANSIENT_POSTGRES_MESSAGE_RE.test(record.message)) {
    return true;
  }

  return record.cause ? isTransientPostgresError(record.cause) : false;
}

/**
 * Runs a read-only PostgreSQL operation with a bounded retry on transient connection/pool errors so
 * a cold-start request burst cannot transiently trip the page error boundary.
 */
export async function withTransientPostgresRetry<T>(
  operation: () => Promise<T>,
  options: { retries?: number; delayMs?: number } = {},
): Promise<T> {
  const retries = options.retries ?? 1;
  const delayMs = options.delayMs ?? 150;

  let attempt = 0;

  while (true) {
    try {
      return await operation();
    } catch (error) {
      if (attempt >= retries || !isTransientPostgresError(error)) {
        throw error;
      }

      attempt += 1;
      await new Promise((resolve) => setTimeout(resolve, delayMs * attempt));
    }
  }
}
