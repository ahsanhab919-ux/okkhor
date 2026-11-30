import Link from "next/link";

export default function RootNotFound() {
  return (
    <main className="page-shell">
      <section className="panel">
        <p className="eyebrow">404 · Not Found</p>
        <h1>That archive record or page could not be found.</h1>
        <p className="lead">
          The link may have moved or the manuscript has not been published yet.
        </p>
        <div className="hero-actions" style={{ marginTop: 20 }}>
          <Link className="button button--primary" href="/archive">
            Browse Master Archive
          </Link>
          <Link className="button button--ghost" href="/">
            Return Home
          </Link>
        </div>
      </section>
    </main>
  );
}
