import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import React, { cache } from "react";

import { getItemForReview } from "@/src/modules/content/application/content-service";
import { ContentError } from "@/src/modules/content/domain/content-errors";
import { ContentReviewDecisionForm, ContentTakedownForm } from "@/src/modules/content/ui/content-review";
import { hasScope } from "@/src/modules/identity/domain/staff-authorization";

import { getSettingsViewer } from "../../../../settings-session";

export const dynamic = "force-dynamic";

type AdminConsoleContentDetailPageProps = {
  params: Promise<{ id: string }>;
};

/**
 * The viewer and the review read are shared by the page and `generateMetadata` in one request;
 * React's `cache` dedupes both lookups so the page still performs one session read and one item
 * read.
 */
const loadViewer = cache(getSettingsViewer);
const loadItemForReview = cache(getItemForReview);

export async function generateMetadata({
  params,
}: AdminConsoleContentDetailPageProps): Promise<Metadata> {
  const { id } = await params;
  const viewer = await loadViewer();

  if (!viewer || !hasScope(viewer.claims, "content-review")) {
    return { title: "Admin Console · Okkhor" };
  }

  try {
    const item = await loadItemForReview(
      { id: viewer.user.id, roles: viewer.user.roles, claims: viewer.claims },
      id,
    );
    return { title: `${item.title} · Admin Console` };
  } catch {
    return { title: "Admin Console · Okkhor" };
  }
}

function formatStamp(value?: string): string | undefined {
  return value ? value.slice(0, 10) : undefined;
}

/**
 * The console's editorial review detail (`/admin-console/content/[id]`), the surviving-console port
 * of the retired `/admin/content/review/[id]`. It renders the source abstract beside the Bangla
 * summary and the reviewer decision island, inside the `okhor-new` Admin Console shell.
 */
export default async function AdminConsoleContentDetailPage({
  params,
}: AdminConsoleContentDetailPageProps) {
  const { id } = await params;
  const viewer = await loadViewer();

  if (!viewer) {
    redirect("/auth?next=%2Fadmin-console");
  }

  if (!hasScope(viewer.claims, "content-review")) {
    redirect("/admin-console");
  }

  const item = await loadItemForReview(
    { id: viewer.user.id, roles: viewer.user.roles, claims: viewer.claims },
    id,
  ).catch((error: unknown) => {
    if (error instanceof ContentError && error.code === "CONTENT_ITEM_NOT_FOUND") {
      notFound();
    }

    throw error;
  });

  const reviewable = item.status === "submitted" || item.status === "under_review";

  return (
    <>
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full bg-primary/15 text-primary text-[11px] font-bold uppercase">
              {item.status}
            </span>
            {item.submittedAt && (
              <span className="text-[11px] font-semibold text-on-surface-variant">
                Submitted {formatStamp(item.submittedAt)}
              </span>
            )}
          </div>
          <h1 className="font-headline text-2xl sm:text-3xl font-extrabold tracking-tight text-on-surface mt-1.5">
            {item.title}
          </h1>
          <p className="text-sm text-on-surface-variant mt-1">
            Review the source abstract beside the Bangla summary, then publish the item or request
            changes.
          </p>
        </div>
        <Link
          href="/admin-console/content"
          className="text-xs font-bold text-primary hover:underline self-start md:self-auto"
        >
          Back to the queue
        </Link>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="space-y-4">
          <section className="p-5 rounded-2xl bg-surface-container border border-outline-variant/20">
            <h2 className="font-headline font-bold text-base text-on-surface">Source Abstract</h2>
            <p className="text-xs text-on-surface-variant mt-0.5">
              Written in {item.sourceLanguage.toUpperCase()}
              {item.sourceUrl ? (
                <>
                  {" · "}
                  <a
                    className="text-primary hover:underline"
                    href={item.sourceUrl}
                    rel="noreferrer"
                    target="_blank"
                  >
                    Original source
                  </a>
                </>
              ) : null}
            </p>
            <p className="text-sm text-on-surface mt-3" lang={item.sourceLanguage}>
              {item.abstract}
            </p>
          </section>

          <section className="p-5 rounded-2xl bg-surface-container border border-outline-variant/20">
            <h2 className="font-headline font-bold text-base text-on-surface">Bangla Summary</h2>
            <p className="text-xs text-on-surface-variant mt-0.5">
              The comprehension summary readers will see. A publish requires it to be present.
            </p>
            {item.summaryBn.trim().length > 0 ? (
              <p className="text-sm text-on-surface mt-3" lang="bn">
                {item.summaryBn}
              </p>
            ) : (
              <p className="text-sm text-tertiary mt-3">
                This item does not carry a Bangla summary yet.
              </p>
            )}
          </section>

          <section className="p-5 rounded-2xl bg-surface-container border border-outline-variant/20">
            <h2 className="font-headline font-bold text-base text-on-surface">Classification</h2>
            {item.tags.length === 0 ? (
              <p className="text-sm text-on-surface-variant mt-2">No tags recorded.</p>
            ) : (
              <div className="flex flex-wrap gap-2 mt-3">
                {item.tags.map((tag) => (
                  <span
                    key={tag}
                    className="px-2.5 py-0.5 rounded-full bg-surface-container-high text-on-surface-variant text-xs font-semibold"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            )}
          </section>

          {item.reviewNote ? (
            <section className="p-5 rounded-2xl bg-surface-container border border-outline-variant/20">
              <h2 className="font-headline font-bold text-base text-on-surface">Latest review note</h2>
              <p className="text-sm text-on-surface mt-2">{item.reviewNote}</p>
            </section>
          ) : null}
        </div>

        <aside className="lg:sticky lg:top-6 self-start space-y-4">
          <ContentReviewDecisionForm
            itemId={item.id}
            labels={{
              error: "The decision could not be saved.",
              decided: "This submission has already been decided.",
              noteLabel: "Review note (shared with the author on request changes)",
              start: "Start review",
              requestChanges: "Request changes",
              publish: "Publish",
              saving: "Saving...",
            }}
            reviewable={reviewable}
            status={item.status}
            updatedAt={item.updatedAt}
          />

          <ContentTakedownForm
            itemId={item.id}
            labels={{
              heading: "Take down",
              intro:
                "Immediately unpublish or remove this item for copyright, abuse, or a policy violation. The action and its reason are recorded in the audit trail.",
              reasonLabel: "Takedown reason (required)",
              reasonPlaceholder: "Describe the copyright, abuse, or policy violation.",
              confirm: "Confirm takedown",
              cancel: "Cancel",
              unpublish: "Unpublish",
              error: "The takedown could not be saved.",
              removed: "This item has been taken down.",
            }}
            status={item.status}
          />
        </aside>
      </div>
    </>
  );
}
