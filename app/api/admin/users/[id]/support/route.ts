import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { z } from "zod";

import { authErrorResponse, getClientIdentifier } from "@/src/modules/identity/api/auth-http";
import { getSessionFromAccessToken } from "@/src/modules/identity/application/auth-service";
import {
  ACCESS_TOKEN_COOKIE,
  OWNER_ACCESS_TOKEN_COOKIE,
} from "@/src/modules/identity/domain/auth-config";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import { hasScope, isOwner, isStaff } from "@/src/modules/identity/domain/staff-authorization";
import { getSharedPostgresPool } from "@/src/modules/platform/infrastructure/postgres-config";

export const runtime = "nodejs";

const supportActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("revoke_sessions"),
    reason: z.string().trim().max(240).optional(),
  }),
  z.object({
    action: z.literal("grant_membership"),
    tier: z.enum(["mobile", "standard", "premium"]),
    durationDays: z.number().int().min(1).max(365),
    reason: z.string().trim().min(2).max(240),
  }),
  z.object({
    action: z.literal("suspend"),
    reason: z.string().trim().min(2).max(240),
  }),
  z.object({
    action: z.literal("restore"),
    reason: z.string().trim().max(240).optional(),
  }),
]);

async function requireMemberSupportActor(request: NextRequest) {
  const ownerToken = request.cookies.get(OWNER_ACCESS_TOKEN_COOKIE)?.value;
  const accessToken = request.cookies.get(ACCESS_TOKEN_COOKIE)?.value;
  if (!ownerToken && !accessToken) {
    throw new AuthError("Authentication is required.", "AUTH_UNAUTHORIZED", 401);
  }
  for (const token of [ownerToken, accessToken]) {
    if (!token) continue;
    try {
      const session = await getSessionFromAccessToken(token);
      if (
        isStaff(session.claims) &&
        (isOwner(session.claims) || hasScope(session.claims, "membership-admin"))
      ) {
        return session;
      }
    } catch {
      // try next cookie
    }
  }
  throw new AuthError("You do not have permission for member support actions.", "AUTH_FORBIDDEN", 403);
}

/** Member support mutations: revoke sessions/devices, grant comped membership, or suspend/restore. */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const session = await requireMemberSupportActor(request);
    const { id: targetUserId } = await context.params;
    const raw = await request.json().catch(() => null);
    const parsed = supportActionSchema.safeParse(raw);

    if (!parsed.success) {
      return NextResponse.json(
        { error: { code: "VALIDATION_FAILED", message: parsed.error.issues[0]?.message ?? "Invalid payload." } },
        { status: 400 },
      );
    }

    const input = parsed.data;
    if ((input.action === "suspend" || input.action === "restore") && !isOwner(session.claims)) {
      throw new AuthError("Only the owner can suspend or restore member accounts.", "AUTH_FORBIDDEN", 403);
    }

    const pool = getSharedPostgresPool();
    const userRes = await pool.query<{ id: string; account_kind: string }>(
      `SELECT id, account_kind FROM auth_users WHERE id = $1 LIMIT 1`,
      [targetUserId],
    );
    if (userRes.rowCount === 0) {
      return NextResponse.json(
        { error: { code: "NOT_FOUND", message: "Member not found." } },
        { status: 404 },
      );
    }
    if (userRes.rows[0].account_kind !== "member") {
      throw new AuthError("Staff accounts must be managed from the Owner console.", "AUTH_FORBIDDEN", 403);
    }

    const ip = getClientIdentifier(request);
    const ua = request.headers.get("user-agent") ?? "";

    if (input.action === "revoke_sessions") {
      await pool.query(
        `UPDATE auth_sessions SET revoked_at = now(), revoke_reason = 'admin_support_revoke' WHERE user_id = $1 AND revoked_at IS NULL`,
        [targetUserId],
      );
      await pool.query(`DELETE FROM auth_devices WHERE user_id = $1`, [targetUserId]);
    } else if (input.action === "grant_membership") {
      const planCode = `${input.tier}_monthly`;
      await pool.query(
        `
          INSERT INTO memberships (user_id, access_starts_at, access_ends_at, revoked_at, updated_at, tier, plan_code, cancel_at_period_end)
          VALUES ($1, now(), now() + ($2::text || ' days')::interval, NULL, now(), $3, $4, true)
          ON CONFLICT (user_id) DO UPDATE SET
            access_starts_at = COALESCE(LEAST(memberships.access_starts_at, now()), now()),
            access_ends_at = GREATEST(COALESCE(memberships.access_ends_at, now()), now()) + ($2::text || ' days')::interval,
            revoked_at = NULL,
            tier = EXCLUDED.tier,
            plan_code = EXCLUDED.plan_code,
            cancel_at_period_end = true,
            updated_at = now()
        `,
        [targetUserId, input.durationDays, input.tier, planCode],
      );
    } else if (input.action === "suspend") {
      await pool.query(`UPDATE auth_users SET deactivated_at = now(), updated_at = now() WHERE id = $1`, [
        targetUserId,
      ]);
      await pool.query(
        `UPDATE auth_sessions SET revoked_at = now(), revoke_reason = 'admin_suspended' WHERE user_id = $1 AND revoked_at IS NULL`,
        [targetUserId],
      );
    } else if (input.action === "restore") {
      await pool.query(`UPDATE auth_users SET deactivated_at = NULL, updated_at = now() WHERE id = $1`, [
        targetUserId,
      ]);
    }

    await pool.query(
      `INSERT INTO auth_admin_audit (id, user_id, event, ip, user_agent, metadata) VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
      [
        randomUUID(),
        session.user.id,
        `member.support.${input.action}`,
        ip,
        ua,
        JSON.stringify({ targetUserId, ...input }),
      ],
    );

    return NextResponse.json(
      { ok: true, action: input.action, targetUserId },
      { status: 200, headers: { "cache-control": "no-store" } },
    );
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }
    throw error;
  }
}
