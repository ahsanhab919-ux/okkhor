import { registerUser } from "@/src/modules/identity/application/auth-service";
import { activateFromProviderEvent } from "@/src/modules/membership/application/membership-service";
import { getMembershipRepository } from "@/src/modules/membership/infrastructure/membership-repository";
import {
  closeSharedPostgresPool,
  getSharedPostgresPool,
} from "@/src/modules/platform/infrastructure/postgres-config";

const HAS_POSTGRES = Boolean(process.env.DATABASE_URL);

describe.skipIf(!HAS_POSTGRES)("membership activation concurrency", () => {
  let userId = "";
  // A unique phone per run: registration rejects a duplicate number and the row persists.
  const phoneNumber = `+88019${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;

  beforeAll(async () => {
    process.env.MEMBERSHIP_STORAGE_DRIVER = "postgres";
    // `membership_payments.user_id` carries a foreign key onto `auth_users`, and
    // `getAuthRepository()` resolves to the in-memory store whenever `NODE_ENV=test`. Without
    // forcing the auth driver here, `registerUser` never writes `auth_users` and the payment insert
    // fails the FK (it only passes locally because `test:postgres` loads `.env.local`).
    process.env.AUTH_STORAGE_DRIVER = "postgres";
    const result = await registerUser({
      phoneNumber,
      displayName: "Concurrency Test",
      password: "Okkhor2026",
      locale: "bn-BD",
      roles: ["learner"],
    });
    userId = result.user.id;
  });

  afterAll(async () => {
    delete process.env.MEMBERSHIP_STORAGE_DRIVER;
    delete process.env.AUTH_STORAGE_DRIVER;
    await closeSharedPostgresPool();
  });

  it("confirms exactly one payment and one membership under a duplicate delivery", async () => {
    const repo = getMembershipRepository();
    const reference = `concurrency-${Date.now()}`;
    const now = new Date().toISOString();

    await repo.createPayment({
      id: crypto.randomUUID(),
      userId,
      provider: "stripe",
      providerReference: reference,
      planCode: "monthly",
      amountMinor: 29900,
      currency: "BDT",
      accessDays: 30,
      status: "pending",
      createdAt: now,
      updatedAt: now,
    });

    const event = {
      providerReference: reference,
      status: "confirmed" as const,
      amountMinor: 29900,
      currency: "BDT",
      gatewayTrxId: "TRX-concurrency-1",
    };

    // The two deliveries race; the row lock must serialize them into one activation.
    const [first, second] = await Promise.all([
      activateFromProviderEvent("stripe", event),
      activateFromProviderEvent("stripe", event),
    ]);

    expect([first.status, second.status].sort()).toEqual(["activated", "already_confirmed"]);

    const { rows: confirmed } = await getSharedPostgresPool().query(
      `SELECT count(*)::int AS total FROM membership_payments WHERE user_id = $1 AND status = 'confirmed'`,
      [userId],
    );
    expect(confirmed[0].total).toBe(1);

    const { rows: memberships } = await getSharedPostgresPool().query(
      `SELECT count(*)::int AS total FROM memberships WHERE user_id = $1`,
      [userId],
    );
    expect(memberships[0].total).toBe(1);

    const stored = await repo.getPaymentByReference("stripe", reference);
    expect(stored?.status).toBe("confirmed");
    expect(stored?.gatewayTrxId).toBe("TRX-concurrency-1");
  });
});
