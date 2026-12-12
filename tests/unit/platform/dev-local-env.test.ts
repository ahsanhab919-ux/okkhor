import {
  commandShell,
  effectiveMigrationUrl,
  localMigrationHost,
  missingLocalSupabaseEnv,
  parseStatusEnv,
} from "../../../scripts/dev-local-env.mjs";

describe("local command launch", () => {
  it("uses the shell on Windows so npx and npm resolve to their command shims", () => {
    expect(commandShell("win32")).toBe(true);
    expect(commandShell("linux")).toBe(false);
    expect(commandShell("darwin")).toBe(false);
  });
});

describe("local migration target", () => {
  it("accepts loopback hosts and rejects a shared database host", () => {
    expect(localMigrationHost("postgresql://postgres:secret@127.0.0.1:64322/postgres")).toBe(
      "127.0.0.1",
    );
    expect(localMigrationHost("postgresql://postgres:secret@localhost:64322/postgres")).toBe(
      "localhost",
    );
    expect(localMigrationHost("postgresql://postgres:secret@[::1]:64322/postgres")).toBe("[::1]");
    expect(localMigrationHost("postgresql://postgres:secret@db.example.com:5432/postgres")).toBeNull();
    expect(localMigrationHost("not-a-url")).toBeNull();
    expect(localMigrationHost("")).toBeNull();
  });

  it("matches db:migrate precedence, including an empty process migration URL", () => {
    expect(
      effectiveMigrationUrl(
        {},
        {
          MIGRATION_DATABASE_URL: "postgresql://postgres:secret@127.0.0.1:64322/postgres",
          DATABASE_URL: "postgresql://okkhor_app:secret@127.0.0.1:64322/postgres",
        },
      ),
    ).toBe("postgresql://postgres:secret@127.0.0.1:64322/postgres");

    expect(
      effectiveMigrationUrl(
        { MIGRATION_DATABASE_URL: "postgresql://postgres:secret@db.example.com:5432/postgres" },
        { MIGRATION_DATABASE_URL: "postgresql://postgres:secret@127.0.0.1:64322/postgres" },
      ),
    ).toBe("postgresql://postgres:secret@db.example.com:5432/postgres");

    expect(
      effectiveMigrationUrl(
        { MIGRATION_DATABASE_URL: "" },
        {
          MIGRATION_DATABASE_URL: "postgresql://postgres:secret@db.example.com:5432/postgres",
          DATABASE_URL: "postgresql://okkhor_app:secret@127.0.0.1:64322/postgres",
        },
      ),
    ).toBe("postgresql://okkhor_app:secret@127.0.0.1:64322/postgres");
  });
});

describe("local Supabase env", () => {
  it("reads the local API URL and secret key from supabase status", () => {
    const status = parseStatusEnv(`
API_URL="http://127.0.0.1:64321"
SECRET_KEY="sb_secret_local"
SERVICE_ROLE_KEY="service-role-local"
PUBLISHABLE_KEY="sb_publishable_local"
`);

    expect(status.API_URL).toBe("http://127.0.0.1:64321");
    expect(status.SECRET_KEY).toBe("sb_secret_local");
  });

  it("fills only the Supabase settings that .env.local does not already define", () => {
    const missing = missingLocalSupabaseEnv(
      { SUPABASE_URL: "http://already-set" },
      {
        API_URL: "http://127.0.0.1:64321",
        SECRET_KEY: "sb_secret_local",
        SERVICE_ROLE_KEY: "service-role-local",
      },
    );

    expect(missing).toEqual({ SUPABASE_SECRET_KEY: "sb_secret_local" });
  });

  it("falls back to the service-role key when the local stack has no secret key", () => {
    const missing = missingLocalSupabaseEnv(
      {},
      {
        API_URL: "http://127.0.0.1:64321",
        SERVICE_ROLE_KEY: "service-role-local",
      },
    );

    expect(missing).toEqual({
      SUPABASE_URL: "http://127.0.0.1:64321",
      SUPABASE_SECRET_KEY: "service-role-local",
    });
  });
});
