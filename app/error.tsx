"use client";

import Link from "next/link";
import { useEffect } from "react";

export default function GlobalRouteError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[app] Unhandled route error:", error);
  }, [error]);

  return (
    <main className="page-shell">
      <section className="panel" role="alert">
        <p className="eyebrow">Application Error</p>
        <h1>Something went wrong while loading this page.</h1>
        <p className="lead">
          The error has been recorded. You can retry the request or return to the Okkhor archive.
        </p>
        <div className="hero-actions" style={{ marginTop: 20 }}>
          <button className="button button--primary" onClick={reset} type="button">
            Try Again
          </button>
          <Link className="button button--ghost" href="/archive">
            Open Master Archive
          </Link>
        </div>
      </section>
    </main>
  );
}
