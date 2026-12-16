import { beforeEach, describe, expect, it } from "vitest";

import {
  listRevenueEntries,
  parseRecordRevenueEntryInput,
  parseSettleRevenueEntryInput,
  recordRevenueEntry,
  setRevenueEntryStatus,
} from "@/src/modules/payments/application/payment-service";
import { PaymentError } from "@/src/modules/payments/domain/payment-errors";
import type { PaymentActor } from "@/src/modules/payments/domain/payment-types";
import {
  getMemoryRevenueRepository,
  getRevenueStore,
  resetRevenueStoreForTesting,
} from "@/src/modules/payments/infrastructure/payment-store";
import type { AccessClaims, MemberRole, StaffTier } from "@/src/modules/identity/domain/auth-types";
import type { StaffScope } from "@/src/modules/identity/domain/staff-scopes";

function memberClaims(sub: string, roles: MemberRole[]): AccessClaims {
  return { sub, sessionId: `s-${sub}`, emailVerified: true, aud: "member", roles, type: "access" };
}

function staffClaims(sub: string, staffTier: StaffTier, scopes: StaffScope[]): AccessClaims {
  return { sub, sessionId: `s-${sub}`, emailVerified: true, aud: "staff", staffTier, scopes, type: "access" };
}

const admin: PaymentActor = {
  id: "u-admin",
  roles: [],
  claims: staffClaims("u-admin", "admin", ["finance"]),
};
const member: PaymentActor = {
  id: "u-member",
  roles: ["learner"],
  claims: memberClaims("u-member", ["learner"]),
};

describe("payments domain rules", () => {
  it("requires a non-empty label", () => {
    expect(() => parseRecordRevenueEntryInput({ label: "", source: "subscription", amount: 5000 })).toThrow();
    expect(() => parseRecordRevenueEntryInput({ label: "   ", source: "subscription", amount: 5000 })).toThrow();
  });

  it("accepts only the supported revenue streams", () => {
    expect(parseRecordRevenueEntryInput({ label: "March", source: "licensing", amount: 5000 }).source).toBe("licensing");
    expect(() => parseRecordRevenueEntryInput({ label: "March", source: "donations", amount: 5000 })).toThrow();
  });

  it("requires a positive whole number of taka", () => {
    expect(parseRecordRevenueEntryInput({ label: "March", source: "subscription", amount: 5000 }).amount).toBe(5000);
    expect(() => parseRecordRevenueEntryInput({ label: "March", source: "subscription", amount: 0 })).toThrow();
    expect(() => parseRecordRevenueEntryInput({ label: "March", source: "subscription", amount: -100 })).toThrow();
    expect(() => parseRecordRevenueEntryInput({ label: "March", source: "subscription", amount: 1.5 })).toThrow();
  });

  it("accepts only pending or settled as a status", () => {
    expect(parseSettleRevenueEntryInput({ id: "e-1", status: "settled" }).status).toBe("settled");
    expect(() => parseSettleRevenueEntryInput({ id: "e-1", status: "refunded" })).toThrow();
  });

  it("surfaces a schema failure as a 400 PAYMENT_VALIDATION_FAILED", () => {
    try {
      parseRecordRevenueEntryInput({ label: "", source: "subscription", amount: 5000 });
      throw new Error("expected a validation failure");
    } catch (error) {
      expect(error).toBeInstanceOf(PaymentError);
      expect((error as PaymentError).code).toBe("PAYMENT_VALIDATION_FAILED");
      expect((error as PaymentError).status).toBe(400);
    }
  });
});

describe("payments service", () => {
  beforeEach(() => {
    resetRevenueStoreForTesting();
  });

  it("stamps a new entry with its recorder, a fresh id, the pending status, and the record time", async () => {
    const entry = await recordRevenueEntry(admin, { label: "March subscriptions", source: "subscription", amount: 5000 });

    expect(entry.id).toHaveLength(36);
    expect(entry.recordedBy).toBe("u-admin");
    expect(entry.status).toBe("pending");
    expect(entry.amount).toBe(5000);
    expect(entry.recordedAt).toBe(entry.updatedAt);
    expect(getRevenueStore().entries).toHaveLength(1);
  });

  it("refuses ledger management by a non-administrator and stores nothing", async () => {
    await expect(
      recordRevenueEntry(member, { label: "March", source: "subscription", amount: 5000 }),
    ).rejects.toMatchObject({ code: "PAYMENT_FORBIDDEN", status: 403 });
    await expect(listRevenueEntries(member)).rejects.toMatchObject({ code: "PAYMENT_FORBIDDEN" });

    expect(getRevenueStore().entries).toHaveLength(0);
  });

  it("rejects a non-positive amount with 400 and stores nothing", async () => {
    await expect(
      recordRevenueEntry(admin, { label: "March", source: "subscription", amount: 0 }),
    ).rejects.toMatchObject({ code: "PAYMENT_VALIDATION_FAILED", status: 400 });

    expect(getRevenueStore().entries).toHaveLength(0);
  });

  it("settles an entry and can reopen it", async () => {
    const entry = await recordRevenueEntry(admin, { label: "March subscriptions", source: "subscription", amount: 5000 });
    const settled = await setRevenueEntryStatus(admin, { id: entry.id, status: "settled" });

    expect(settled.status).toBe("settled");
    expect(settled.updatedAt >= entry.recordedAt).toBe(true);

    const reopened = await setRevenueEntryStatus(admin, { id: entry.id, status: "pending" });

    expect(reopened.status).toBe("pending");
    expect(getRevenueStore().entries[0]?.status).toBe("pending");
  });

  it("lists the recorded entries", async () => {
    await recordRevenueEntry(admin, { label: "A", source: "episode", amount: 1200 });
    await recordRevenueEntry(admin, { label: "B", source: "sponsorship", amount: 90000 });

    expect(await listRevenueEntries(admin)).toHaveLength(2);
  });

  it("fails a status change for an unknown entry with 404", async () => {
    await expect(setRevenueEntryStatus(admin, { id: "missing", status: "settled" })).rejects.toMatchObject({
      code: "PAYMENT_NOT_FOUND",
      status: 404,
    });
  });
});

describe("payments memory repository", () => {
  beforeEach(() => {
    resetRevenueStoreForTesting();
  });

  it("persists an entry, reads it back, and reports an unknown status change", async () => {
    const repository = getMemoryRevenueRepository();
    const entry = {
      id: "e-1",
      label: "March subscriptions",
      source: "subscription" as const,
      amount: 5000,
      status: "pending" as const,
      recordedBy: "u-admin",
      recordedAt: "2026-11-29T00:00:00.000Z",
      updatedAt: "2026-11-29T00:00:00.000Z",
    };

    await repository.createEntry(entry);

    expect(await repository.listEntries()).toEqual([entry]);
    await expect(repository.updateEntryStatus("missing", "settled", "2026-11-29T00:00:00.000Z")).resolves.toBeUndefined();
  });
});
