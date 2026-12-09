import Link from "next/link";

export default function StaffNotFound() {
  return (
    <div className="dark okhor-shell min-h-screen bg-surface text-on-surface flex items-center justify-center p-6">
      <div className="w-full max-w-md rounded-2xl bg-surface-container border border-outline-variant/25 p-7 text-center space-y-4">
        <div className="w-12 h-12 mx-auto rounded-2xl bg-primary/15 text-primary flex items-center justify-center">
          <span className="material-symbols-outlined text-2xl">search_off</span>
        </div>
        <h1 className="font-headline text-xl font-extrabold text-on-surface">Page not found</h1>
        <p className="text-sm text-on-surface-variant">
          That staff page does not exist. Return to the console to continue.
        </p>
        <Link
          href="/admin-console"
          className="inline-block px-4 py-2 rounded-xl bg-gradient-to-br from-primary-container to-primary text-on-primary-container text-xs font-bold"
        >
          Back to the console
        </Link>
      </div>
    </div>
  );
}
