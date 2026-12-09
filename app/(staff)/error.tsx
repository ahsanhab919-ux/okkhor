"use client";

export default function StaffError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="dark okhor-shell min-h-screen bg-surface text-on-surface flex items-center justify-center p-6">
      <div className="w-full max-w-md rounded-2xl bg-surface-container border border-outline-variant/25 p-7 text-center space-y-4">
        <p className="text-[11px] font-bold uppercase tracking-widest text-outline">Staff</p>
        <h1 className="font-headline text-xl font-extrabold text-on-surface">Something went wrong</h1>
        <p className="text-sm text-on-surface-variant">
          This admin screen failed to load. Retrying usually clears it.
        </p>
        <button
          type="button"
          onClick={reset}
          className="px-4 py-2 rounded-xl bg-gradient-to-br from-primary-container to-primary text-on-primary-container text-xs font-bold"
        >
          Try again
        </button>
      </div>
    </div>
  );
}
