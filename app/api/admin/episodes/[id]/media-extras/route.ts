import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { z } from "zod";

import { authErrorResponse } from "@/src/modules/identity/api/auth-http";
import { getSessionFromAccessToken } from "@/src/modules/identity/application/auth-service";
import {
  ACCESS_TOKEN_COOKIE,
  OWNER_ACCESS_TOKEN_COOKIE,
} from "@/src/modules/identity/domain/auth-config";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import { hasScope, isStaff } from "@/src/modules/identity/domain/staff-authorization";
import { getSharedPostgresPool } from "@/src/modules/platform/infrastructure/postgres-config";

export const runtime = "nodejs";

const updateMediaExtrasSchema = z.object({
  previewClipUrl: z.string().trim().max(500).nullable().optional(),
  addReferenceAsset: z
    .object({
      title: z.string().trim().min(2).max(160),
      fileName: z.string().trim().min(1).max(160),
      r2ObjectKey: z.string().trim().min(3).max(400),
      mimeType: z.string().trim().max(120).optional(),
      accessLevel: z.enum(["free", "members_only"]).optional(),
    })
    .optional(),
});

async function requireContentEditor(request: NextRequest) {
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
        (hasScope(session.claims, "content-review") || hasScope(session.claims, "media-manager"))
      ) {
        return session;
      }
    } catch {
      // try next cookie
    }
  }
  throw new AuthError("You do not have permission to edit episode media extras.", "AUTH_FORBIDDEN", 403);
}

/** Read an episode's preview clip URL and downloadable reference assets. */
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    await requireContentEditor(request);
    const { id: episodeId } = await context.params;
    const pool = getSharedPostgresPool();

    const [epRes, assetsRes] = await Promise.all([
      pool.query<{ preview_clip_url: string | null }>(
        `SELECT preview_clip_url FROM episodes WHERE id = $1 LIMIT 1`,
        [episodeId],
      ),
      pool.query<{
        id: string;
        title: string;
        file_name: string;
        r2_object_key: string;
        mime_type: string;
        access_level: string;
        download_count: number;
      }>(
        `SELECT id, title, file_name, r2_object_key, mime_type, access_level, download_count FROM episode_reference_assets WHERE episode_id = $1 ORDER BY created_at DESC`,
        [episodeId],
      ),
    ]);

    if (epRes.rowCount === 0) {
      return NextResponse.json(
        { error: { code: "NOT_FOUND", message: "Episode not found." } },
        { status: 404 },
      );
    }

    return NextResponse.json(
      {
        previewClipUrl: epRes.rows[0].preview_clip_url ?? "",
        referenceAssets: assetsRes.rows.map((r) => ({
          id: r.id,
          title: r.title,
          fileName: r.file_name,
          r2ObjectKey: r.r2_object_key,
          mimeType: r.mime_type,
          accessLevel: r.access_level,
          downloadCount: r.download_count,
        })),
      },
      { status: 200, headers: { "cache-control": "no-store" } },
    );
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }
    throw error;
  }
}

/** Update an episode's preview clip URL and/or attach a downloadable reference asset. */
export async function PUT(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const session = await requireContentEditor(request);
    const { id: episodeId } = await context.params;
    const raw = await request.json().catch(() => null);
    const parsed = updateMediaExtrasSchema.safeParse(raw);

    if (!parsed.success) {
      return NextResponse.json(
        { error: { code: "VALIDATION_FAILED", message: parsed.error.issues[0]?.message ?? "Invalid input." } },
        { status: 400 },
      );
    }

    const pool = getSharedPostgresPool();
    if (parsed.data.previewClipUrl !== undefined) {
      const cleanUrl = parsed.data.previewClipUrl?.trim() || null;
      await pool.query(
        `UPDATE episodes SET preview_clip_url = $2, updated_at = now() WHERE id = $1`,
        [episodeId, cleanUrl],
      );
    }

    if (parsed.data.addReferenceAsset) {
      const a = parsed.data.addReferenceAsset;
      await pool.query(
        `
          INSERT INTO episode_reference_assets (id, episode_id, scholar_owner_id, title, file_name, mime_type, byte_size, r2_object_key, access_level)
          VALUES ($1, $2, $3, $4, $5, $6, 0, $7, $8)
        `,
        [
          randomUUID(),
          episodeId,
          session.user.id,
          a.title,
          a.fileName,
          a.mimeType || "application/pdf",
          a.r2ObjectKey,
          a.accessLevel || "members_only",
        ],
      );
    }

    return NextResponse.json({ ok: true }, { status: 200, headers: { "cache-control": "no-store" } });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }
    throw error;
  }
}

/** Remove a downloadable reference asset from an episode. */
export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    await requireContentEditor(request);
    const { id: episodeId } = await context.params;
    const assetId = request.nextUrl.searchParams.get("assetId")?.trim();
    if (!assetId) {
      return NextResponse.json(
        { error: { code: "VALIDATION_FAILED", message: "assetId query parameter is required." } },
        { status: 400 },
      );
    }

    const pool = getSharedPostgresPool();
    await pool.query(
      `DELETE FROM episode_reference_assets WHERE id = $1 AND episode_id = $2`,
      [assetId, episodeId],
    );
    return NextResponse.json({ ok: true }, { status: 200, headers: { "cache-control": "no-store" } });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }
    throw error;
  }
}
