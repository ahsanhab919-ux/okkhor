import {
  getPostgresConnectionString,
  getPostgresPoolConfig,
  isTransientPostgresError,
  withTransientPostgresRetry,
} from "@/src/modules/platform/infrastructure/postgres-config";

describe("postgres config", () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv };
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  it("builds pool config from documented environment variables", () => {
    process.env.DATABASE_URL = "postgres://postgres:postgres@localhost:5432/okkhor";
    process.env.DB_POOL_MAX = "24";
    process.env.DB_POOL_IDLE_TIMEOUT_MS = "15000";
    process.env.DB_POOL_CONNECTION_TIMEOUT_MS = "3000";
    process.env.DB_POOL_MAX_USES = "4000";
    process.env.DB_STATEMENT_TIMEOUT_MS = "20000";
    process.env.DB_IDLE_IN_TRANSACTION_TIMEOUT_MS = "12000";

    const config = getPostgresPoolConfig();

    expect(config.connectionString).toBe(process.env.DATABASE_URL);
    expect(config.max).toBe(24);
    expect(config.idleTimeoutMillis).toBe(15000);
    expect(config.connectionTimeoutMillis).toBe(3000);
    expect(config.maxUses).toBe(4000);
    expect(config.statement_timeout).toBe(20000);
    expect(config.idle_in_transaction_session_timeout).toBe(12000);
  });

  it("falls back to safe defaults when optional pool settings are invalid", () => {
    process.env.DATABASE_URL = "postgres://postgres:postgres@localhost:5432/okkhor";
    process.env.DB_POOL_MAX = "0";
    process.env.DB_POOL_IDLE_TIMEOUT_MS = "abc";
    process.env.DB_POOL_CONNECTION_TIMEOUT_MS = "-1";
    process.env.DB_POOL_MAX_USES = "NaN";
    process.env.DB_STATEMENT_TIMEOUT_MS = "abc";
    process.env.DB_IDLE_IN_TRANSACTION_TIMEOUT_MS = "";

    const config = getPostgresPoolConfig();

    expect(config.max).toBe(10);
    expect(config.idleTimeoutMillis).toBe(10000);
    expect(config.connectionTimeoutMillis).toBe(5000);
    expect(config.maxUses).toBe(7500);
    expect(config.statement_timeout).toBe(15000);
    expect(config.idle_in_transaction_session_timeout).toBe(15000);
  });

  it("fails explicitly when DATABASE_URL is missing", () => {
    delete process.env.DATABASE_URL;

    expect(() => getPostgresConnectionString()).toThrow("DATABASE_URL is required");
  });

  it("classifies transient connection/pool errors without retrying config or SQL errors", () => {
    expect(isTransientPostgresError(Object.assign(new Error("reset"), { code: "ECONNRESET" }))).toBe(true);
    expect(isTransientPostgresError(Object.assign(new Error("shutdown"), { code: "57P01" }))).toBe(true);
    expect(isTransientPostgresError(new Error("Connection terminated unexpectedly"))).toBe(true);
    expect(isTransientPostgresError(new Error("timeout exceeded when trying to connect"))).toBe(true);

    expect(isTransientPostgresError(new Error("DATABASE_URL is required"))).toBe(false);
    expect(isTransientPostgresError(Object.assign(new Error("syntax error"), { code: "42601" }))).toBe(false);
  });

  it("retries once on a transient error and returns the recovered result", async () => {
    let attempts = 0;
    const result = await withTransientPostgresRetry(
      async () => {
        attempts += 1;
        if (attempts === 1) {
          throw new Error("Connection terminated unexpectedly");
        }
        return "ok";
      },
      { retries: 1, delayMs: 1 },
    );

    expect(result).toBe("ok");
    expect(attempts).toBe(2);
  });

  it("does not retry non-transient errors", async () => {
    let attempts = 0;
    await expect(
      withTransientPostgresRetry(
        async () => {
          attempts += 1;
          throw new Error("Content storage misconfiguration: DATABASE_URL is required");
        },
        { retries: 2, delayMs: 1 },
      ),
    ).rejects.toThrow("DATABASE_URL is required");

    expect(attempts).toBe(1);
  });
});
