export default function SiteLoading() {
  return (
    <div
      aria-live="polite"
      className="flex min-h-[60vh] w-full flex-col items-center justify-center gap-4 bg-surface text-on-surface"
      role="status"
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- animated brand SVG loader */}
      <img
        alt=""
        className="h-11 w-11"
        height={44}
        src="/brand/okkhor-loader.svg"
        width={44}
      />
      <span className="sr-only">Loading Okkhor…</span>
    </div>
  );
}
