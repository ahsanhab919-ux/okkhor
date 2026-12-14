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

  it("pages a member's payment history strictly older than a keyset cursor", async () => {
    const repo = getMembershipRepository();
    // A dedicated member so the history is exactly the rows this test seeds, not the file's others.
    const member = await provisionUser({
      email: `membership-page-${Date.now()}@pg.example.com`,
      phoneNumber: `0172${String(Date.now()).slice(-7)}`,
      displayName: "Paged Member",
      password: "Okkhor2026",
      locale: "bn-BD",
      roles: ["learner"],
    });

    const at = (day: number) => `2026-05-0${day}T00:00:00.000Z`;
    for (let day = 1; day <= 3; day += 1) {
      await repo.createPayment({
        id: crypto.randomUUID(),
        userId: member.user.id,
        provider: "bkash",
        providerReference: `page-${member.user.id}-${day}`,
        planCode: "standard-monthly",
        amountMinor: 34900,
        currency: "BDT",
        accessDays: 30,
        status: "confirmed",
        confirmedAt: at(day),
        createdAt: at(day),
        updatedAt: at(day),
      });
    }

    const firstPage = await repo.listPaymentsForUser(member.user.id, { limit: 2 });
    expect(firstPage.map((payment) => payment.createdAt)).toEqual([at(3), at(2)]);

    const last = firstPage[1];
    const secondPage = await repo.listPaymentsForUser(member.user.id, {
      limit: 2,
      before: { createdAt: last.createdAt, id: last.id },
    });
    expect(secondPage.map((payment) => payment.createdAt)).toEqual([at(1)]);
  });
});
