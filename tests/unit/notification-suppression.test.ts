import { createHmac } from "node:crypto";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  clearSuppression,
  isDestinationSuppressed,
  listSuppressions,
  recordSuppression,
} from "@/src/modules/notifications/application/notification-suppression-service";
import {
  normalizeSuppressionAddress,
  suppressionAddressFor,
} from "@/src/modules/notifications/domain/notification-suppression";
import {
  getMemoryNotificationSuppressionRepository,
  resetNotificationSuppressionStoreForTesting,
} from "@/src/modules/notifications/infrastructure/notification-suppression-store";
import { verifyDeliveryWebhookSignature } from "@/src/modules/notifications/infrastructure/notification-webhook-signature";
import type { NotificationDestination } from "@/src/modules/platform/domain/notification-types";

/** Runs the verifier and returns the error it threw, or `undefined` when it accepted the call. */
function signatureError(rawBody: string, header: string | null): unknown {
  try {
    verifyDeliveryWebhookSignature(rawBody, header);
  } catch (error) {
    return error;
  }

  return undefined;
}

describe("notification suppression domain", () => {
  it("normalizes an email by trimming and lowercasing", () => {
    expect(normalizeSuppressionAddress("email", "  Ops@Example.com ")).toBe("ops@example.com");
  });

  it("normalizes a phone number to its digits", () => {
    expect(normalizeSuppressionAddress("sms", "+880 171-234 5678")).toBe("8801712345678");
  });

  it("resolves the suppression address for an email destination", () => {
    expect(suppressionAddressFor("email", { email: "Member@Example.com" })).toEqual({
      channel: "email",
      address: "member@example.com",
    });
  });

  it("resolves the suppression address for an sms destination", () => {
    expect(suppressionAddressFor("sms", { phoneNumber: "+8801712345678" })).toEqual({
      channel: "sms",
      address: "8801712345678",
    });
  });

  it("returns undefined for a channel with no usable contact point", () => {
    const emailOnly: NotificationDestination = { email: "member@example.com" };

    expect(suppressionAddressFor("sms", emailOnly)).toBeUndefined();
    // The `log` channel never leaves the process, so it is never suppressible.
    expect(suppressionAddressFor("log", emailOnly)).toBeUndefined();
  });
});

describe("delivery webhook signature", () => {
  const SECRET = "whsec_delivery_1";

  function sign(rawBody: string, secret = SECRET): string {
    return createHmac("sha256", secret).update(rawBody, "utf8").digest("hex");
  }

  beforeEach(() => {
    process.env.NOTIFICATION_DELIVERY_WEBHOOK_SECRET = SECRET;
  });

  afterEach(() => {
    delete process.env.NOTIFICATION_DELIVERY_WEBHOOK_SECRET;
  });

  it("accepts a bare hex signature over the raw body", () => {
    const rawBody = JSON.stringify({ channel: "email", address: "x@y.z", reason: "bounce" });

    expect(signatureError(rawBody, sign(rawBody))).toBeUndefined();
  });

  it("accepts a sha256=-prefixed signature", () => {
    const rawBody = "{}";

    expect(signatureError(rawBody, `sha256=${sign(rawBody)}`)).toBeUndefined();
  });

  it("rejects a missing signature header", () => {
    expect(signatureError("{}", null)).toMatchObject({
      code: "NOTIFICATION_SIGNATURE_INVALID",
      status: 401,
    });
  });

  it("rejects a tampered body", () => {
    const rawBody = "{}";

    expect(signatureError(`${rawBody} `, sign(rawBody))).toMatchObject({
      code: "NOTIFICATION_SIGNATURE_INVALID",
      status: 401,
    });
  });

  it("fails closed when the signing secret is unset", () => {
    delete process.env.NOTIFICATION_DELIVERY_WEBHOOK_SECRET;
    const rawBody = "{}";

    expect(signatureError(rawBody, sign(rawBody))).toMatchObject({
      code: "NOTIFICATION_SIGNATURE_INVALID",
      status: 401,
    });
  });
});

describe("notification suppression service", () => {
  beforeEach(() => {
    resetNotificationSuppressionStoreForTesting();
  });

  it("records a normalized suppression and reports the destination suppressed", async () => {
    const stored = await recordSuppression({
      channel: "email",
      address: "Ops@Example.com ",
      reason: "bounce",
      source: "webhook",
    });

    expect(stored).toMatchObject({
      channel: "email",
      address: "ops@example.com",
      reason: "bounce",
      source: "webhook",
    });
    expect(await isDestinationSuppressed("email", "ops@example.com")).toBe(true);
    // The fan-out check normalizes too, so a differently-cased stored address still matches.
    expect(await isDestinationSuppressed("email", "OPS@EXAMPLE.COM")).toBe(true);
    expect(await isDestinationSuppressed("email", "other@example.com")).toBe(false);
  });

  it("is idempotent on (channel, address), preserving the original identity", async () => {
    const first = await recordSuppression({
      channel: "sms",
      address: "8801712345678",
      reason: "bounce",
      source: "webhook",
    });
    const again = await recordSuppression({
      channel: "sms",
      address: "+880 171-234 5678",
      reason: "complaint",
      source: "webhook",
    });
    const rows = await listSuppressions();

    expect(rows).toHaveLength(1);
    expect(again.id).toBe(first.id);
    expect(again.createdAt).toBe(first.createdAt);
    expect(again.reason).toBe("complaint");
  });

  it("lists suppressions newest first", async () => {
    const repository = getMemoryNotificationSuppressionRepository();

    await repository.addSuppression({
      id: "older",
      channel: "email",
      address: "older@example.com",
      reason: "bounce",
      source: "webhook",
      createdAt: "2026-01-01T00:00:00.000Z",
    });
    await repository.addSuppression({
      id: "newer",
      channel: "email",
      address: "newer@example.com",
      reason: "complaint",
      source: "admin",
      createdAt: "2026-01-02T00:00:00.000Z",
    });

    expect((await listSuppressions()).map((suppression) => suppression.id)).toEqual(["newer", "older"]);
  });

  it("clears a suppression and rejects an unknown id", async () => {
    const stored = await recordSuppression({
      channel: "email",
      address: "member@example.com",
      reason: "manual",
      source: "admin",
    });

    const cleared = await clearSuppression(stored.id);

    expect(cleared.id).toBe(stored.id);
    expect(await isDestinationSuppressed("email", "member@example.com")).toBe(false);

    await expect(clearSuppression("missing")).rejects.toMatchObject({
      code: "NOTIFICATION_SUPPRESSION_NOT_FOUND",
      status: 404,
    });
  });

  it("rejects an invalid channel, address, or reason", async () => {
    // The `log` channel is never suppressible.
    await expect(
      recordSuppression({ channel: "log", address: "x@y.z", reason: "bounce", source: "webhook" }),
    ).rejects.toMatchObject({ code: "NOTIFICATION_VALIDATION_FAILED", status: 400 });

    await expect(
      recordSuppression({ channel: "email", address: "   ", reason: "bounce", source: "webhook" }),
    ).rejects.toMatchObject({ code: "NOTIFICATION_VALIDATION_FAILED" });

    // A phone number with no digits has no deliverable form.
    await expect(
      recordSuppression({ channel: "sms", address: "not-a-number", reason: "bounce", source: "webhook" }),
    ).rejects.toMatchObject({ code: "NOTIFICATION_VALIDATION_FAILED" });

    await expect(
      recordSuppression({ channel: "email", address: "a@b.c", reason: "weird", source: "webhook" }),
    ).rejects.toMatchObject({ code: "NOTIFICATION_VALIDATION_FAILED" });
  });
});
