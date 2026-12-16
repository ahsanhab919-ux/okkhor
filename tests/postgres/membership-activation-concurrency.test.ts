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
  // A unique email per run: registration rejects a duplicate address and the row persists.
  const email = `concurrency-${Math.floor(Math.random() * 1e8)}@example.com`;

  beforeAll(async () => {
    process.env.MEMBERSHIP_STORAGE_DRIVER = "postgres";
    // `membership_payments.user_id` carries a foreign key onto `auth_users`, and
    // `getAuthRepository()` resolves to the in-memory store whenever `NODE_ENV=test`. Without
    // forcing the auth driver here, `registerUser` never writes `auth_users` and the payment insert
    // fails the FK (it only passes locally because `test:postgres` loads `.env.local`).
    process.env.AUTH_STORAGE_DRIVER = "postgres";
    const result = await registerUser({
      email,
      displayName: "Concurrency Test",
      password: "Okkhor2026",
      locale: "bn-BD",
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

    // The two deliveries race; the confirmation must be atomic so only one activates.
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

  it("rolls back the confirmation when the entitlement write fails, so a retry still grants access", async () => {
    const { user } = await registerUser({
      email: `rollback-${Math.floor(Math.random() * 1e8)}@example.com`,
      displayName: "Rollback Test",
      password: "Okkhor2026",
      locale: "bn-BD",
    });

    const repo = getMembershipRepository();
    const reference = `rollback-${Date.now()}`;
    const now = new Date().toISOString();

    await repo.createPayment({
      id: crypto.randomUUID(),
      userId: user.id,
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

    const payment = await repo.getPaymentByReference("stripe", reference);
    expect(payment?.status).toBe("pending");

    const at = new Date().toISOString();

    // Force the entitlement write to fail (an unparseable timestamp): the whole unit of work —
    // including the `confirmed` transition that precedes it — must roll back, so the payment is
    // not left confirmed without access.
    await expect(
      repo.activatePayment(
        { ...payment!, status: "confirmed", confirmedAt: at, accessAppliedAt: at, updatedAt: at },
        () => ({
          record: {
            userId: user.id,
            accessStartsAt: at,
            accessEndsAt: "not-a-timestamp",
            updatedAt: at,
          },
        }),
      ),
    ).rejects.toThrow();

    // Rolled back cleanly: still `pending` and no membership, so a replay is not stranded at
    // `already_confirmed` without access.
    expect((await repo.getPaymentByReference("stripe", reference))?.status).toBe("pending");
    const { rows: afterFailure } = await getSharedPostgresPool().query(
      `SELECT count(*)::int AS total FROM memberships WHERE user_id = $1`,
      [user.id],
    );
    expect(afterFailure[0].total).toBe(0);

    // A retry through the real activation path now succeeds and grants access.
    const outcome = await activateFromProviderEvent("stripe", {
      providerReference: reference,
      status: "confirmed",
      amountMinor: 29900,
      currency: "BDT",
      gatewayTrxId: "TRX-rollback-1",
    });
    expect(outcome.status).toBe("activated");

    expect((await repo.getPaymentByReference("stripe", reference))?.status).toBe("confirmed");
    const { rows: granted } = await getSharedPostgresPool().query(
      `SELECT count(*)::int AS total FROM memberships WHERE user_id = $1`,
      [user.id],
    );
    expect(granted[0].total).toBe(1);
  });

  it("accumulates both terms when two payments activate for one member", async () => {
    const { user } = await registerUser({
      email: `renewal-${Math.floor(Math.random() * 1e8)}@example.com`,
      displayName: "Renewal Test",
      password: "Okkhor2026",
      locale: "bn-BD",
    });

    const repo = getMembershipRepository();
    const now = Date.now();

    const makePayment = (suffix: string) => ({
      id: crypto.randomUUID(),
      userId: user.id,
      provider: "stripe",
      providerReference: `renew-${suffix}-${Date.now()}`,
      planCode: "monthly",
      amountMinor: 29900,
      currency: "BDT",
      accessDays: 30,
      status: "pending" as const,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    const first = makePayment("a");
    const second = makePayment("b");
    await repo.createPayment(first);
    await repo.createPayment(second);

    // Two independent renewals race. The per-member serialization must let each extend from the
    // other's committed window, so both 30-day terms land (~60 days) instead of the later write
    // overwriting the earlier term and losing paid time (`P1`).
    const [outcomeA, outcomeB] = await Promise.all([
      activateFromProviderEvent("stripe", {
        providerReference: first.providerReference,
        status: "confirmed",
        amountMinor: 29900,
        currency: "BDT",
        gatewayTrxId: "TRX-renew-a",
      }),
      activateFromProviderEvent("stripe", {
        providerReference: second.providerReference,
        status: "confirmed",
        amountMinor: 29900,
        currency: "BDT",
        gatewayTrxId: "TRX-renew-b",
      }),
    ]);

    expect(outcomeA.status).toBe("activated");
    expect(outcomeB.status).toBe("activated");

    const membership = await repo.getMembership(user.id);
    expect(membership).toBeDefined();
    const days = (new Date(membership!.accessEndsAt).getTime() - now) / (24 * 60 * 60 * 1000);
    // ~60 days: losing one term would leave ~30 days.
    expect(days).toBeGreaterThan(59);
    expect(days).toBeLessThan(61);

    const { rows } = await getSharedPostgresPool().query(
      `SELECT count(*)::int AS total FROM membership_payments WHERE user_id = $1 AND status = 'confirmed'`,
      [user.id],
    );
    expect(rows[0].total).toBe(2);
  });

  it("leaves a failed stripe event unclaimed so the same event id can activate on retry", async () => {
    const repo = getMembershipRepository();
    const reference = `retry-event-${Date.now()}`;
    const now = new Date().toISOString();
    const eventId = `evt_retry_${Date.now()}`;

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

    await expect(
      activateFromProviderEvent("stripe", {
        providerReference: reference,
        status: "confirmed",
        amountMinor: 1,
        currency: "BDT",
        eventId,
      }),
    ).rejects.toThrow();

    const { rows: claimedAfterFailure } = await getSharedPostgresPool().query(
      `SELECT count(*)::int AS total FROM membership_webhook_events WHERE provider = 'stripe' AND event_id = $1`,
      [eventId],
    );
    expect(claimedAfterFailure[0].total).toBe(0);
    expect((await repo.getPaymentByReference("stripe", reference))?.status).toBe("pending");

    const outcome = await activateFromProviderEvent("stripe", {
      providerReference: reference,
      status: "confirmed",
      amountMinor: 29900,
      currency: "BDT",
      eventId,
    });
    expect(outcome.status).toBe("activated");

    const replay = await activateFromProviderEvent("stripe", {
      providerReference: reference,
      status: "confirmed",
      amountMinor: 29900,
      currency: "BDT",
      eventId,
    });
    expect(replay.status).toBe("ignored");

    const { rows: claimedAfterSuccess } = await getSharedPostgresPool().query(
      `SELECT count(*)::int AS total FROM membership_webhook_events WHERE provider = 'stripe' AND event_id = $1`,
      [eventId],
    );
    expect(claimedAfterSuccess[0].total).toBe(1);
  });

  it("does not mark a confirmed payment failed when a failure webhook arrives late", async () => {
    const repo = getMembershipRepository();
    const reference = `late-failure-${Date.now()}`;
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

    const activated = await activateFromProviderEvent("stripe", {
      providerReference: reference,
      status: "confirmed",
      amountMinor: 29900,
      currency: "BDT",
      eventId: `evt_paid_${Date.now()}`,
    });
    expect(activated.status).toBe("activated");

    const late = await activateFromProviderEvent("stripe", {
      providerReference: reference,
      status: "failed",
      amountMinor: 29900,
      currency: "BDT",
      eventId: `evt_failed_${Date.now()}`,
    });
    expect(late.status).toBe("already_confirmed");
    expect((await repo.getPaymentByReference("stripe", reference))?.status).toBe("confirmed");

    const stored = await repo.getPaymentByReference("stripe", reference);
    const changed = await repo.markPaymentUnpaidIfPending(
      stored!.id,
      "failed",
      new Date().toISOString(),
    );
    expect(changed).toBe(false);
    expect((await repo.getPaymentById(stored!.id))?.status).toBe("confirmed");
  });
});
