import Link from "next/link";
import { redirect } from "next/navigation";
import React from "react";

import { FeedbackForm } from "@/src/modules/feedback/ui/feedback-form";

import { getFeedbackViewer } from "../feedback-session";

export const dynamic = "force-dynamic";

/**
 * The `/feedback` page, aligned to the Stitch "Share Your Thoughts" screen: a category select, a
 * message box and an optional contact email, with the member's own email prefilled. The two
 * informational cards point at real routes, and no admin queue consumes submissions yet
 * (`feedback-slice.md` §4).
 */
export default async function FeedbackPage() {
  const viewer = await getFeedbackViewer();

  if (!viewer) {
    redirect("/auth?next=/feedback");
  }

  return (
    <section className="content-band feedback-page">
      <div className="section-heading">
        <div>
          <p className="eyebrow eyebrow--blue">Feedback</p>
          <h2>Share Your Thoughts</h2>
        </div>
        <p>Your insights help us illuminate the archive for everyone.</p>
      </div>

      <FeedbackForm initialEmail={viewer.user.email} />

      <div className="feedback-help">
        <div className="feedback-help__card">
          <h3>Need help immediately?</h3>
          <p>Check the community for quick answers to common questions.</p>
          <Link className="feedback-help__link" href="/community">
            Visit the community
          </Link>
        </div>
        <div className="feedback-help__card">
          <h3>Explore the archive</h3>
          <p>Read the research archive while you wait for a reply.</p>
          <Link className="feedback-help__link" href="/content">
            Browse the archive
          </Link>
        </div>
      </div>
    </section>
  );
}
