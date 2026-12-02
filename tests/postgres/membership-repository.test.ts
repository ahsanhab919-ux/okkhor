import { registerUser } from "@/src/modules/identity/application/auth-service";
import { getMembershipRepository } from "@/src/modules/membership/infrastructure/membership-repository";
import { closeSharedPostgresPool } from "@/src/modules/platform/infrastructure/postgres-config";

const HAS_POSTGRES = Boolean(process.env.DATABASE_URL);

describe.skipIf(!HAS_POSTGRES)("postgres membership repository", () => {
  let userId = "";

  beforeAll(async () => {
    process.env.MEMBERSHIP_STORAGE_DRIVER = "postgres";
    const result = await registerUser({
      phoneNumber: "01710000001",
      displayName: "Membership Test",
      password: "Okkhor2026",
      locale: "bn-BD",
      roles: ["learner"],
    });
    userId = result.user.id;
  });

  afterAll(async () => {
    delete process.env.MEMBERSHIP_STORAGE_DRIVER;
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
});
