import { beforeEach, describe, expect, it } from "vitest";

import { resolvePlaybackAccess } from "@/src/modules/episodes/application/playback-access";
import type { AccessClaims, MemberRole } from "@/src/modules/identity/domain/auth-types";
import { hasActiveAccess } from "@/src/modules/membership/application/access-service";
import {
  activateFromProviderEvent,
  getMembershipState,
  refundMembershipPayment,
  setMembershipCancellation,
  startCheckout,
} from "@/src/modules/membership/application/membership-service";
import type { PaymentProvider } from "@/src/modules/membership/domain/payment-provider";
import { getMembershipRepository } from "@/src/modules/membership/infrastructure/membership-repository";
import { resetMembershipStoreForTesting } from "@/src/modules/membership/infrastructure/membership-store";
import { createBkashProvider } from "@/src/modules/membership/infrastructure/providers/bkash-provider";

const SANDBOX_CONFIG = {
  baseUrl: "https://tokenized.sandbox.bka.sh/v1.2.0-beta",
  username: "sandboxUser",
  password: "sandboxPassword",
  appKey: "sandboxAppKey",
  appSecret: "sandboxAppSecret",
};

function memberActor(userId: string, roles: MemberRole[] = []) {
  const claims: AccessClaims = {
    sub: userId,
    sessionId: `s-${userId}`,
    emailVerified: true,
    aud: "member",
    roles,
    type: "access",
  };
  return { id: userId, claims };
}

function ownerActor(userId: string) {
  const claims: AccessClaims = {
    sub: userId,
    sessionId: `s-${userId}`,
    emailVerified: true,
    aud: "staff",
    staffTier: "owner",
    scopes: [],
    type: "access",
  };
  return { id: userId, claims };
}

function createSandboxFetchMock(): typeof fetch {
  return (async (url: string | URL, init?: RequestInit) => {
    const href = String(url);
    const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};

    if (href.endsWith("/token/grant")) {
      return new Response(JSON.stringify({ id_token: "sbx-token-1", expires_in: 3600 }), {
        status: 200,
      });
    }

    if (href.endsWith("/create")) {
      return new Response(
        JSON.stringify({
          statusCode: "0000",
          paymentID: "SBX-PAY-1",
          bkashURL: "https://sandbox.payment.bkash.com/redirect/SBX-PAY-1",
          merchantInvoiceNumber: body.merchantInvoiceNumber,
        }),
        { status: 200 },
      );
    }

    if (href.endsWith("/payment/refund")) {
      return new Response(
        JSON.stringify({
          statusCode: "0000",
          trxID: "SBX-REFUND-1",
          amount: String(body.amount ?? "349.00"),
          currency: "BDT",
        }),
        { status: 200 },
      );
    }

    return new Response("Not Found", { status: 404 });
  }) as typeof fetch;
}

describe("bKash sandbox membership & playback access lifecycle", () => {
  beforeEach(() => {
    resetMembershipStoreForTesting();
  });

  it("grants member access after bKash checkout activation, preserves access until period end on cancel, and denies access after subscription expires", async () => {
    const provider: PaymentProvider = createBkashProvider(SANDBOX_CONFIG, createSandboxFetchMock());
    const userId = "user-bkash-lifecycle";
    const actor = memberActor(userId);

    // 1. Before checkout: no active membership -> denied for members_only, allowed for free
    const initial = await getMembershipState(userId);
    expect(initial.status).toBe("none");
    expect(
      resolvePlaybackAccess(
        { accessLevel: "members_only" },
        { hasActiveAccess: await hasActiveAccess(userId) },
      ),
    ).toEqual({ allowed: false, accessLevel: "members_only", reason: "membership_required" });
    expect(
      resolvePlaybackAccess(
        { accessLevel: "free" },
        { hasActiveAccess: await hasActiveAccess(userId) },
      ),
    ).toEqual({ allowed: true, accessLevel: "free", reason: "free" });

    // 2. Start bKash sandbox checkout
    const checkout = await startCheckout(
      actor,
      { planCode: "monthly", provider: "bkash" },
      {
        provider,
        urls: {
          successUrl: ({ paymentId }) =>
            `http://localhost:3000/account/membership?status=success&paymentId=${paymentId}`,
          failUrl: "http://localhost:3000/account/membership?status=fail",
          cancelUrl: "http://localhost:3000/account/membership?status=cancel",
          ipnUrl: "http://localhost:3000/api/payments/webhooks/bkash",
        },
        customer: { name: "Sandbox Member", phone: "01711000001" },
      },
    );
    expect(checkout.redirectUrl).toContain("sandbox.payment.bkash.com");

    // 3. bKash confirms payment -> membership active -> members_only playback allowed
    await activateFromProviderEvent("bkash", {
      providerReference: checkout.providerReference,
      status: "confirmed",
      amountMinor: 29900,
      currency: "BDT",
    });

    const activeState = await getMembershipState(userId);
    expect(activeState.status).toBe("active");
    expect(await hasActiveAccess(userId)).toBe(true);
    expect(
      resolvePlaybackAccess(
        { accessLevel: "members_only" },
        { hasActiveAccess: await hasActiveAccess(userId) },
      ),
    ).toEqual({ allowed: true, accessLevel: "members_only", reason: "active_membership" });

    // 4. Replay of the same confirmed bKash event is idempotent (no double extension)
    await activateFromProviderEvent("bkash", {
      providerReference: checkout.providerReference,
      status: "confirmed",
      amountMinor: 29900,
      currency: "BDT",
    });
    const replayedState = await getMembershipState(userId);
    expect(replayedState.renewalAt).toBe(activeState.renewalAt);

    // 5. Cancel at period end: member retains access until accessEndsAt
    const cancelled = await setMembershipCancellation(actor, true);
    expect(cancelled.status).toBe("active");
    expect(cancelled.cancelAtPeriodEnd).toBe(true);
    expect(
      resolvePlaybackAccess(
        { accessLevel: "members_only" },
        { hasActiveAccess: await hasActiveAccess(userId) },
      ),
    ).toEqual({ allowed: true, accessLevel: "members_only", reason: "active_membership" });

    // 6. Subscription ends (accessEndsAt passes) -> status is expired -> members_only playback DENIED
    const repo = getMembershipRepository();
    const pastIso = new Date(Date.now() - 60_000).toISOString();
    await repo.upsertMembership({
      userId,
      tier: "standard",
      planCode: "standard-monthly",
      accessStartsAt: new Date(Date.now() - 31 * 86_400_000).toISOString(),
      accessEndsAt: pastIso,
      cancelAtPeriodEnd: true,
      updatedAt: new Date().toISOString(),
    });

    const expired = await getMembershipState(userId);
    expect(expired.status).toBe("expired");
    expect(await hasActiveAccess(userId)).toBe(false);
    expect(
      resolvePlaybackAccess(
        { accessLevel: "members_only" },
        { hasActiveAccess: await hasActiveAccess(userId) },
      ),
    ).toEqual({ allowed: false, accessLevel: "members_only", reason: "membership_required" });
    expect(
      resolvePlaybackAccess(
        { accessLevel: "free" },
        { hasActiveAccess: await hasActiveAccess(userId) },
      ),
    ).toEqual({ allowed: true, accessLevel: "free", reason: "free" });
  });

  it("denies member access immediately after a bKash refund", async () => {
    const provider: PaymentProvider = createBkashProvider(SANDBOX_CONFIG, createSandboxFetchMock());
    const userId = "user-bkash-refund";
    const actor = memberActor(userId);

    const checkout = await startCheckout(
      actor,
      { planCode: "monthly", provider: "bkash" },
      {
        provider,
        urls: {
          successUrl: ({ paymentId }) =>
            `http://localhost:3000/account/membership?status=success&paymentId=${paymentId}`,
          failUrl: "http://localhost:3000/account/membership?status=fail",
          cancelUrl: "http://localhost:3000/account/membership?status=cancel",
          ipnUrl: "http://localhost:3000/api/payments/webhooks/bkash",
        },
        customer: { name: "Refund Member", phone: "01711000002" },
      },
    );

    await activateFromProviderEvent("bkash", {
      providerReference: checkout.providerReference,
      status: "confirmed",
      amountMinor: 29900,
      currency: "BDT",
    });
    expect(await hasActiveAccess(userId)).toBe(true);

    const stored = await getMembershipRepository().getPaymentByReference(
      "bkash",
      checkout.providerReference,
    );
    expect(stored).toBeDefined();

    await refundMembershipPayment(
      ownerActor("owner-1"),
      stored!.id,
      { reason: "Customer requested refund", revokeAccess: true, idempotencyKey: "refund-sbx-1" },
      { provider },
    );

    const afterRefund = await getMembershipState(userId);
    expect(afterRefund.status).toBe("revoked");
    expect(await hasActiveAccess(userId)).toBe(false);
    expect(
      resolvePlaybackAccess(
        { accessLevel: "members_only" },
        { hasActiveAccess: await hasActiveAccess(userId) },
      ),
    ).toEqual({ allowed: false, accessLevel: "members_only", reason: "membership_required" });
  });
});
