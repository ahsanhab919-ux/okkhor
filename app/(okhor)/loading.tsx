export default function OkhorLoading() {
  return (
    <div className="dark okhor-shell min-h-screen bg-surface text-on-surface flex items-center justify-center p-6">
      <div className="w-full max-w-md rounded-2xl bg-surface-container border border-outline-variant/20 p-6 space-y-4">
        <div className="h-3 w-28 rounded-full bg-primary/25 animate-pulse" />
        <div className="h-7 w-3/4 rounded-lg bg-surface-container-high animate-pulse" />
        <div className="space-y-2">
          <div className="h-3 w-full rounded bg-surface-container-high animate-pulse" />
          <div className="h-3 w-5/6 rounded bg-surface-container-high animate-pulse" />
        </div>
      </div>
    </div>
  );
}
