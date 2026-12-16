"use client";

import { useEffect, useRef, type ReactNode } from "react";

export type ConfirmDialogTone = "danger" | "default";

export type ConfirmDialogProps = {
  open: boolean;
  title: string;
  body?: ReactNode;
  confirmLabel: string;
  cancelLabel: string;
  tone?: ConfirmDialogTone;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
};

/**
 * The one confirmation beat every destructive action is routed through: an accessible modal that
 * focuses the confirm button on open, cancels on Escape or scrim click, and never mounts when
 * closed. Presentational only — every string is a resolved prop and each caller reuses its own
 * labels (`ADR-002`). The panel carries no transform transition, so it is reduced-motion safe.
 */
export function ConfirmDialog({
  open,
  title,
  body,
  confirmLabel,
  cancelLabel,
  tone = "default",
  busy = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const confirmRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) {
      return;
    }

    confirmRef.current?.focus();

    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onCancel();
      }
    }

    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onCancel]);

  if (!open) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-[150] flex items-center justify-center bg-black/60 p-4"
      onClick={onCancel}
    >
      <div
        aria-label={title}
        aria-modal="true"
        className="w-full max-w-sm rounded-2xl border border-outline-variant/30 bg-surface-container p-5 shadow-xl"
        onClick={(event) => event.stopPropagation()}
        role="dialog"
      >
        <h2 className="font-headline text-base font-bold text-on-surface">{title}</h2>
        {body ? <div className="mt-2 text-sm text-on-surface-variant">{body}</div> : null}
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button
            className="rounded-xl border border-outline-variant/30 px-4 py-2 text-xs font-bold text-on-surface-variant transition-colors hover:text-on-surface disabled:opacity-60"
            disabled={busy}
            onClick={onCancel}
            type="button"
          >
            {cancelLabel}
          </button>
          <button
            className={`rounded-xl px-4 py-2 text-xs font-bold transition-colors disabled:opacity-60 ${
              tone === "danger" ? "bg-error text-on-error hover:bg-error/90" : "bg-primary text-on-primary hover:bg-primary/90"
            }`}
            disabled={busy}
            onClick={onConfirm}
            ref={confirmRef}
            type="button"
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
