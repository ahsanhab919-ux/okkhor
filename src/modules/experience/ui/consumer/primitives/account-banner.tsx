import type { ReactNode } from "react";

export type AccountBannerTone = "success" | "error";

/**
 * The pinned status banner — Netflix's green "saved" strip, lifted into the primitive set so every
 * account surface confirms an action the same way instead of painting inline coloured text. It is
 * presentational only: the caller owns the message, the tone, and the lifetime. `role` is `alert`
 * for a failure and `status` for a success, so assistive tech announces each correctly.
 */
export function AccountBanner({ tone, children }: { tone: AccountBannerTone; children: ReactNode }) {
  const isError = tone === "error";

  return (
    <div
      role={isError ? "alert" : "status"}
      className={`flex items-start gap-2 rounded-xl border px-4 py-3 text-sm ${
        isError ? "border-error/30 bg-error/5 text-error" : "border-primary/30 bg-primary/5 text-primary"
      }`}
    >
      <span aria-hidden className="material-symbols-outlined text-lg">
        {isError ? "error" : "check_circle"}
      </span>
      <span>{children}</span>
    </div>
  );
}
