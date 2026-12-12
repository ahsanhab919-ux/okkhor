import { provisionUser } from "@/src/modules/identity/application/auth-service";
import { getMembershipRepository } from "@/src/modules/membership/infrastructure/membership-repository";
import { closeSharedPostgresPool } from "@/src/modules/platform/infrastructure/postgres-config";

const HAS_POSTGRES = Boolean(process.env.DATABASE_URL);

describe.skipIf(!HAS_POSTGRES)("postgres membership repository", () => {
  let userId = "";

  beforeAll(async () => {
    process.env.MEMBERSHIP_STORAGE_DRIVER = "postgres";
    // Under NODE_ENV=test the auth repository defaults to memory, which would leave the user
    // missing from Postgres and trip the membership_payments_user_id_fkey constraint.
    process.env.AUTH_STORAGE_DRIVER = "postgres";
    const result = await provisionUser({
      email: `membership-${Date.now()}@pg.example.com`,
      phoneNumber: `0171${String(Date.now()).slice(-7)}`,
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

  it("records a gateway payment id and lists payments", async () => {
    const repo = getMembershipRepository();
    const id = crypto.randomUUID();
    const reference = `gw-${Date.now()}`;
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
    await repo.setGatewayPaymentId(id, "cs_123");
    expect((await repo.getPaymentById(id))?.gatewayPaymentId).toBe("cs_123");

    const listed = await repo.listPayments({ limit: 5 });
    expect(listed.some((payment) => payment.id === id)).toBe(true);
  });

  it("releases a refund claim after a failed gateway call and will not clear a settled refund", async () => {
    const repo = getMembershipRepository();
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    await repo.createPayment({
      id,
      userId,
      provider: "bkash",
      providerReference: `refund-${Date.now()}`,
      planCode: "monthly",
      amountMinor: 29900,
      currency: "BDT",
      accessDays: 30,
      status: "confirmed",
      gatewayPaymentId: "GW-pg",
      gatewayTrxId: "TRX-pg",
      confirmedAt: now,
      createdAt: now,
      updatedAt: now,
    });

    const key = `refund:${id}`;
    const claimed = await repo.claimRefund(id, key, now);
    expect(claimed?.refundIdempotencyKey).toBe(key);

    await repo.releaseRefundClaim(id, key);
    expect((await repo.getPaymentById(id))?.refundIdempotencyKey).toBeUndefined();

    const reclaimed = await repo.claimRefund(id, key, now);
    expect(reclaimed?.refundIdempotencyKey).toBe(key);

    const settled = await repo.settleRefund(id, key, {
      refundedAt: now,
      refundReference: "REF-pg",
    });
    expect(settled).toBe(true);

    await repo.releaseRefundClaim(id, key);
    const afterSettle = await repo.getPaymentById(id);
    expect(afterSettle?.status).toBe("refunded");
    expect(afterSettle?.refundIdempotencyKey).toBe(key);
    expect(await repo.claimRefund(id, "refund:other", now)).toBeUndefined();
  });
});
