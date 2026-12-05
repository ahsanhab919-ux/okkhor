"use client";

import { createContext, useContext, type ReactNode } from "react";

/**
 * The localized copy for the shell's failure surfaces (`ADR-002`). The `(okhor)` layout resolves it
 * server-side via `t(locale, …)` and provides it here, so the client `error.tsx` boundary can render
 * translated copy without pulling the i18n catalog into the client bundle.
 */
export type FailureCopy = {
  notFoundEyebrow: string;
  notFoundTitle: string;
  notFoundLead: string;
  notFoundWatch: string;
  notFoundHome: string;
  errorEyebrow: string;
  errorTitle: string;
  errorLead: string;
  errorRetry: string;
  errorWatch: string;
};

/** The English fallback, so the boundary still renders if no provider is above (e.g. a layout error). */
const FALLBACK_FAILURE_COPY: FailureCopy = {
  notFoundEyebrow: "404 · Not Found",
  notFoundTitle: "Archive record not found",
  notFoundLead:
    "The page you requested could not be found. The link may have moved, or it has not been published yet.",
  notFoundWatch: "Go to Watch",
  notFoundHome: "Go to Home",
  errorEyebrow: "Application Error",
  errorTitle: "Something went wrong",
  errorLead:
    "An unexpected issue occurred while loading this page. Try again, or return to Watch.",
  errorRetry: "Try Again",
  errorWatch: "Back to Watch",
};

const FailureCopyContext = createContext<FailureCopy | null>(null);

export function FailureCopyProvider({ copy, children }: { copy: FailureCopy; children: ReactNode }) {
  return <FailureCopyContext.Provider value={copy}>{children}</FailureCopyContext.Provider>;
}

/** The provided failure copy, or the English fallback when no provider is above. */
export function useFailureCopy(): FailureCopy {
  return useContext(FailureCopyContext) ?? FALLBACK_FAILURE_COPY;
}
