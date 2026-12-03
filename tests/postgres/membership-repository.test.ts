import { registerUser } from "@/src/modules/identity/application/auth-service";
import { getMembershipRepository } from "@/src/modules/membership/infrastructure/membership-repository";
import { closeSharedPostgresPool } from "@/src/modules/platform/infrastructure/postgres-config";

const HAS_POSTGRES = Boolean(process.env.DATABASE_URL);

describe.skipIf(!HAS_POSTGRES)("postgres membership repository", () => {
  let userId = "";
  // A unique phone per run: registration rejects a duplicate number, so a fixed one makes the
  // suite fail on the second local run (the row persists between runs).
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
      displayName: "Membership Test",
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

  it("round-trips a pending payment including its plan code", async () => {
    const repo = getMembershipRepository();
    const reference = `test-${Date.now()}`;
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
    const found = await repo.getPaymentByReference("stripe", reference);
    expect(found?.planCode).toBe("monthly");
  });

  it("round-trips the gateway payment id", async () => {
    const repo = getMembershipRepository();
    const reference = `test-gateway-${Date.now()}`;
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    await repo.createPayment({
      id,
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

    await repo.setGatewayPaymentId(id, "cs_test_gateway_1");

    const found = await repo.getPaymentById(id);
    expect(found?.gatewayPaymentId).toBe("cs_test_gateway_1");
  });
});
