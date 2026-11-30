"use client";

/** A transient Scholar OS notice (okhor-new `AppContext` toast tone). */
export type ScholarOsToastTone = "success" | "warning" | "info";

export type ScholarOsToast = {
  id: number;
  message: string;
  tone: ScholarOsToastTone;
};

/**
 * The okhor-new `ToastContainer`, taking its queue and dismiss label as props rather than reading a
 * global app context. Renders nothing when the queue is empty, and its copy arrives already
 * localized from the shell's `labels`.
 */
export function ScholarOsToastContainer({
  toasts,
  dismissLabel,
  onDismiss,
}: {
  toasts: ScholarOsToast[];
  dismissLabel: string;
  onDismiss: (id: number) => void;
}) {
  if (toasts.length === 0) {
    return null;
  }

  return (
    <div
      className="fixed bottom-6 right-6 z-[160] flex flex-col gap-2.5 max-w-sm w-full pointer-events-none px-4 sm:px-0"
      aria-live="polite"
    >
      {toasts.map((toast) => {
        const toneIcon =
          toast.tone === "success" ? "check_circle" : toast.tone === "warning" ? "warning" : "info";
        const toneColor =
          toast.tone === "success"
            ? "text-primary"
            : toast.tone === "warning"
              ? "text-tertiary"
              : "text-primary";

        return (
          <div
            key={toast.id}
            className="pointer-events-auto flex items-center gap-3 px-4 py-3 rounded-xl bg-surface-container-highest border border-outline-variant/40 shadow-2xl text-on-surface animate-okkhor-slide-up"
          >
            <span className={`material-symbols-outlined text-xl shrink-0 ${toneColor}`}>
              {toneIcon}
            </span>
            <p className="text-xs sm:text-sm font-medium flex-1 leading-snug">{toast.message}</p>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              aria-label={dismissLabel}
              className="text-on-surface-variant hover:text-on-surface p-1 rounded"
            >
              <span className="material-symbols-outlined text-base">close</span>
            </button>
          </div>
        );
      })}
    </div>
  );
}
