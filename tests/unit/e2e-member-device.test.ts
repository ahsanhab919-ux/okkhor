import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";

// @ts-expect-error -- plain ESM helper script without a .d.ts declaration
import { mintEphemeralMemberDevice } from "../../scripts/qa/_member-device.mjs";
// @ts-expect-error -- plain ESM helper script without a .d.ts declaration
import { buildLocalE2eEnv, parseLocalE2eArgs } from "../../scripts/qa/e2e-local.mjs";

describe("e2e-local argument and env parsing", () => {
  it("preserves default public behavior when --member is not passed", () => {
    const parsed = parseLocalE2eArgs(["--grep-invert", "@member", "--reporter=list"]);

    expect(parsed.forceBuild).toBe(false);
    expect(parsed.memberMode).toBe(false);
    expect(parsed.playwrightArgs).toEqual([
      "test",
      "--grep-invert",
      "@member",
      "--reporter=list",
      "--workers=4",
    ]);

    const env = buildLocalE2eEnv({});
    expect(env.OKKHOR_BASE_URL).toBe("http://localhost:3000");
    expect(env.CSP_MODE).toBeUndefined();
    expect(env.MEMBER_DEVICE_TOKEN).toBeUndefined();
  });

  it("enables @member grep, strips --member/--build, and defaults CSP_MODE=enforce", () => {
    const parsed = parseLocalE2eArgs(["--build", "--member", "--reporter=list"]);

    expect(parsed.forceBuild).toBe(true);
    expect(parsed.memberMode).toBe(true);
    expect(parsed.playwrightArgs).toEqual([
      "test",
      "--reporter=list",
      "--grep",
      "@member",
      "--workers=4",
    ]);

    const env = buildLocalE2eEnv(
      {},
      {
        memberMode: true,
        device: { token: "raw-token", storageStatePath: "test-results/.auth/member.json" },
      },
    );
    expect(env.CSP_MODE).toBe("enforce");
    expect(env.MEMBER_DEVICE_TOKEN).toBe("raw-token");
    expect(env.MEMBER_STORAGE_STATE_PATH).toBe("test-results/.auth/member.json");
  });

  it("respects explicit --grep, --workers, and CSP_MODE overrides in --member mode", () => {
    const parsed = parseLocalE2eArgs(["--member", "--grep", "O-6", "--workers=2"]);

    expect(parsed.playwrightArgs).toEqual(["test", "--grep", "O-6", "--workers=2"]);

    const env = buildLocalE2eEnv({ CSP_MODE: "report-only" }, { memberMode: true });
    expect(env.CSP_MODE).toBe("report-only");
  });
});

describe("mintEphemeralMemberDevice", () => {
  it("mints a sha256-hashed device row and revokes the exact row on cleanup", async () => {
    const queries: Array<{ sql: string; params: unknown[] }> = [];
    const end = vi.fn().mockResolvedValue(undefined);
    const client = {
      query: vi.fn(async (sql: string, params: unknown[]) => {
        queries.push({ sql, params });
        if (sql.includes("SELECT id FROM auth_users")) {
          return { rows: [{ id: "user-123" }] };
        }
        return { rows: [] };
      }),
      end,
    };

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    try {
      const device = await mintEphemeralMemberDevice({
        email: "miriam.gault@demo.okkhor.io",
        logPrefix: "e2e:local:member",
        connectFn: async () => ({ client, label: "local (127.0.0.1)" }),
      });

      expect(queries).toHaveLength(2);
      expect(queries[0].sql).toContain("SELECT id FROM auth_users");
      expect(queries[1].sql).toContain("INSERT INTO auth_devices");
      const expectedHash = createHash("sha256").update(device.token).digest("hex");
      expect(queries[1].params[0]).toBe(device.deviceId);
      expect(queries[1].params[1]).toBe("user-123");
      expect(queries[1].params[2]).toBe(expectedHash);

      await device.revoke();
      // Calling revoke twice is a safe no-op.
      await device.revoke();

      expect(queries).toHaveLength(3);
      expect(queries[2].sql).toContain("DELETE FROM auth_devices WHERE id = $1");
      expect(queries[2].params).toEqual([device.deviceId]);
      expect(end).toHaveBeenCalledTimes(1);
    } finally {
      logSpy.mockRestore();
    }
  });

  it("closes the database client when the member user is missing", async () => {
    const end = vi.fn().mockResolvedValue(undefined);
    const client = {
      query: vi.fn().mockResolvedValue({ rows: [] }),
      end,
    };

    await expect(
      mintEphemeralMemberDevice({
        email: "missing@demo.okkhor.io",
        connectFn: async () => ({ client, label: "local (127.0.0.1)" }),
      }),
    ).rejects.toThrow("no user with email missing@demo.okkhor.io");

    expect(end).toHaveBeenCalledTimes(1);
  });
});
