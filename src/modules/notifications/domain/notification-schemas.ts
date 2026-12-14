import { z } from "zod";

import { NOTIFICATION_CATEGORIES, type NotificationCategory } from "./notification-types";

export const DEFAULT_NOTIFICATION_PAGE_SIZE = 20;
export const MAX_NOTIFICATION_PAGE_SIZE = 50;

/**
 * Parses the inbox `limit`. An absent, non-numeric, or non-positive value falls back to the default
 * page size and any value above the maximum is clamped, so the parse never fails — `limit` is a
 * best-effort narrowing, matching the other lists' clamps (`notifications-slice.md` §6).
 */
function clampLimit(value: unknown): number {
  const parsed = typeof value === "number" ? value : Number.parseInt(String(value ?? ""), 10);

  if (!Number.isFinite(parsed) || parsed <= 0) {
    return DEFAULT_NOTIFICATION_PAGE_SIZE;
  }

  return Math.min(Math.floor(parsed), MAX_NOTIFICATION_PAGE_SIZE);
}

/** A cursor edge must be a parseable ISO instant; anything else means "no cursor" (`§6`). */
function normalizeCursorInstant(value: unknown): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }

  const trimmed = value.trim();

  if (trimmed === "" || Number.isNaN(new Date(trimmed).getTime())) {
    return undefined;
  }

  return trimmed;
}

function normalizeCursorId(value: unknown): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }

  const trimmed = value.trim();

  return trimmed === "" ? undefined : trimmed;
}

/** An unrecognized category is treated as "no filter" rather than failing the parse (`§5.2`). */
function normalizeCategory(value: unknown): NotificationCategory | undefined {
  return typeof value === "string" && (NOTIFICATION_CATEGORIES as readonly string[]).includes(value)
    ? (value as NotificationCategory)
    : undefined;
}

/**
 * Accepts a real boolean or the query strings a request carries (`?unread=true`, `?unread=1`), so
 * the truthy-string coercion the route needs lives in one place (`§5.4`). Anything else is "no
 * filter", so a malformed value never fails the parse.
 */
function normalizeUnread(value: unknown): boolean | undefined {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  if (typeof value === "boolean") {
    return value;
  }

  const normalized = String(value).toLowerCase();

  if (normalized === "true" || normalized === "1") {
    return true;
  }

  if (normalized === "false" || normalized === "0") {
    return false;
  }

  return undefined;
}

/**
 * The inbox page query: the clamped `limit`, the keyset cursor (`beforeCreatedAt`/`beforeId`), and
 * the two server-side filters (`category`, `unread`). Every field is a best-effort narrowing — an
 * unusable value is dropped — so a parse never fails (`notifications-slice.md` §6).
 */
export const listNotificationsSchema = z
  .object({
    limit: z.unknown().optional(),
    beforeCreatedAt: z.unknown().optional(),
    beforeId: z.unknown().optional(),
    category: z.unknown().optional(),
    unread: z.unknown().optional(),
  })
  .transform(({ limit, beforeCreatedAt, beforeId, category, unread }) => ({
    limit: clampLimit(limit),
    beforeCreatedAt: normalizeCursorInstant(beforeCreatedAt),
    beforeId: normalizeCursorId(beforeId),
    category: normalizeCategory(category),
    unread: normalizeUnread(unread),
  }));

export type ListNotificationsPayload = z.infer<typeof listNotificationsSchema>;
