import { notFound, redirect } from "next/navigation";
import React from "react";

import { AdminCommunityThreadConsoleScreen } from "@/src/modules/experience/ui/admin-console";
import { getModerationThread } from "@/src/modules/community/application/community-service";
import { CommunityError } from "@/src/modules/community/domain/community-errors";

import { getSettingsViewer } from "../../../../settings-session";

export const dynamic = "force-dynamic";

type AdminConsoleCommunityThreadPageProps = {
  params: Promise<{ id: string }>;
};

function excerpt(body: string) {
  return body.length > 180 ? `${body.slice(0, 180).trimEnd()}…` : body;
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
  const viewer = await getSettingsViewer();

  if (!viewer || !viewer.user.roles.includes("admin")) {
    redirect("/auth");
  }

  const { thread, replies } = await getModerationThread(
    { id: viewer.user.id, roles: viewer.user.roles },
    id,
  ).catch((error: unknown) => {
    if (error instanceof CommunityError && error.code === "COMMUNITY_THREAD_NOT_FOUND") {
      notFound();
    }

    throw error;
  });

  return (
    <AdminCommunityThreadConsoleScreen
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
