import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import React, { cache } from "react";

import {
  AdminCommunityThreadConsoleScreen,
} from "@/src/modules/experience/ui/admin-console/admin-community-screens";
import { getModerationThread } from "@/src/modules/community/application/community-service";
import {
  canManageCommunity,
  canModerateCommunity,
} from "@/src/modules/community/domain/community-authorization";
import { CommunityError } from "@/src/modules/community/domain/community-errors";

import { getStaffViewer } from "../../../../settings-session";

export const dynamic = "force-dynamic";

type AdminConsoleCommunityThreadPageProps = {
  params: Promise<{ id: string }>;
};

const loadViewer = cache(getStaffViewer);
const loadModerationThread = cache(getModerationThread);

function excerpt(body: string) {
  return body.length > 180 ? `${body.slice(0, 180).trimEnd()}…` : body;
}

export async function generateMetadata({
  params,
}: AdminConsoleCommunityThreadPageProps): Promise<Metadata> {
  const { id } = await params;
  const viewer = await loadViewer();

  if (!viewer || !canManageCommunity(viewer.claims)) {
    return { title: "Admin Console · Okkhor" };
  }

  try {
    const { thread } = await loadModerationThread(
      { id: viewer.user.id, roles: viewer.user.roles, claims: viewer.claims },
      id,
    );
    return { title: `${thread.title} · Admin Console` };
  } catch {
    return { title: "Admin Console · Okkhor" };
  }
}

/**
 * A moderated thread (`/admin-console/community/[id]`) with all of its replies, hidden ones
 * included, plus the moderation controls — the surviving-console port of the retired
 * `/admin/community/[id]`.
 */
export default async function AdminConsoleCommunityThreadPage({
  params,
}: AdminConsoleCommunityThreadPageProps) {
  const { id } = await params;
  const viewer = await loadViewer();

  if (!viewer) {
    redirect("/auth/admin?next=%2Fadmin-console");
  }

  if (!canManageCommunity(viewer.claims)) {
    redirect("/admin-console");
  }

  const canModerate = canModerateCommunity(viewer.claims);

  const { thread, replies } = await loadModerationThread(
    { id: viewer.user.id, roles: viewer.user.roles, claims: viewer.claims },
    id,
  ).catch((error: unknown) => {
    if (error instanceof CommunityError && error.code === "COMMUNITY_THREAD_NOT_FOUND") {
      notFound();
    }

    throw error;
  });

  return (
    <AdminCommunityThreadConsoleScreen
      canModerate={canModerate}
      replies={replies.map((reply) => ({
        id: reply.id,
        body: reply.body,
        moderationState: reply.moderationState,
        createdAt: reply.createdAt,
      }))}
      thread={{
        id: thread.id,
        title: thread.title,
        category: thread.category,
        excerpt: excerpt(thread.body),
        moderationState: thread.moderationState,
        locked: thread.locked,
        replyCount: replies.length,
        createdAt: thread.createdAt,
      }}
    />
  );
}
