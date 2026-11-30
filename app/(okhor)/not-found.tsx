import Link from "next/link";

export default function OkhorNotFound() {
  return (
    <div className="dark okhor-shell min-h-screen bg-surface text-on-surface flex items-center justify-center p-6">
      <div className="w-full max-w-md rounded-2xl bg-surface-container border border-outline-variant/25 p-7 text-center space-y-4">
        <div className="w-12 h-12 mx-auto rounded-2xl bg-primary/15 text-primary flex items-center justify-center">
          <span className="material-symbols-outlined text-2xl">search_off</span>
        </div>
        <h1 className="font-headline text-xl font-extrabold text-on-surface">
          Archive record not found
        </h1>
        <p className="text-sm text-on-surface-variant">
          The research monograph or workspace page you requested could not be found.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
          <Link
            href="/archive"
            className="px-4 py-2 rounded-xl bg-gradient-to-br from-primary-container to-primary text-on-primary-container text-xs font-bold"
          >
            Browse Master Archive
          </Link>
          <Link
            href="/home"
            className="px-4 py-2 rounded-xl bg-surface-container-high border border-outline-variant/25 text-xs font-bold text-on-surface hover:border-primary"
          >
            Go to Home
          </Link>
        </div>
      </div>
    </div>
  );
}
