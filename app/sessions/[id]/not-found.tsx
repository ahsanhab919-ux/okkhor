import Link from "next/link";
import React from "react";

export default function SessionNotFound() {
  return (
    <section className="content-band">
      <div className="section-heading">
        <div>
          <p className="eyebrow eyebrow--blue">Not Found</p>
          <h1>This session is unavailable</h1>
        </div>
        <p>It may have been removed, or the link is incorrect.</p>
      </div>

      <Link className="inline-link inline-link--featured" href="/sessions">
        Back to sessions
      </Link>
    </section>
  );
}
