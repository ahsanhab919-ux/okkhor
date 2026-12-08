// src/modules/platform/resilience/application/policies.ts
import type { DependencyPolicy } from "../domain/dependency-policy";

/** Reads a positive integer timeout from the environment, keeping the fallback otherwise. */
function timeoutFromEnv(envName: string, fallbackMs: number): number {
  const raw = Number.parseInt(process.env[envName] ?? "", 10);

  return Number.isFinite(raw) && raw > 0 ? raw : fallbackMs;
}

/**
 * Per-dependency resilience policies (spec §4). Timeouts reuse the environment variables the adapters
 * already honour (AI_SUMMARY_TIMEOUT_MS, NOTIFICATION_EMAIL_TIMEOUT_MS, NOTIFICATION_SMS_TIMEOUT_MS)
 * so adopting the command never stretches a healthy call's budget (spec D5).
 */
export const DEPENDENCY_POLICIES = {
  openrouter: {
    name: "openrouter",
    timeoutMs: timeoutFromEnv("AI_SUMMARY_TIMEOUT_MS", 15_000),
    maxConcurrent: 8,
    failureThreshold: 5,
    cooldownMs: 30_000,
  },
  gemini: {
    name: "gemini",
    timeoutMs: timeoutFromEnv("AI_SUMMARY_TIMEOUT_MS", 15_000),
    maxConcurrent: 8,
    failureThreshold: 5,
    cooldownMs: 30_000,
  },
  email: {
    name: "email",
    timeoutMs: timeoutFromEnv("NOTIFICATION_EMAIL_TIMEOUT_MS", 10_000),
    maxConcurrent: 4,
    failureThreshold: 3,
    cooldownMs: 60_000,
  },
  sms: {
    name: "sms",
    timeoutMs: timeoutFromEnv("NOTIFICATION_SMS_TIMEOUT_MS", 10_000),
    maxConcurrent: 4,
    failureThreshold: 3,
    cooldownMs: 60_000,
  },
  hibp: {
    name: "hibp",
    timeoutMs: timeoutFromEnv("HIBP_TIMEOUT_MS", 2_500),
    maxConcurrent: 16,
    failureThreshold: 5,
    cooldownMs: 60_000,
  },
  r2: {
    name: "r2",
    timeoutMs: timeoutFromEnv("R2_TIMEOUT_MS", 15_000),
    maxConcurrent: 8,
    failureThreshold: 5,
    cooldownMs: 30_000,
  },
  r2Stream: {
    // Bulk byte transfers (a mezzanine download, an artifact upload): a much longer budget than a
    // metadata call, and a smaller bulkhead so a few large streams cannot saturate the box.
    name: "r2-stream",
    timeoutMs: timeoutFromEnv("R2_STREAM_TIMEOUT_MS", 600_000),
    maxConcurrent: 4,
    failureThreshold: 5,
    cooldownMs: 30_000,
  },
  payments: {
    name: "payments",
    timeoutMs: timeoutFromEnv("PAYMENT_TIMEOUT_MS", 15_000),
    maxConcurrent: 4,
    failureThreshold: 3,
    cooldownMs: 60_000,
  },
} as const satisfies Record<string, DependencyPolicy>;
